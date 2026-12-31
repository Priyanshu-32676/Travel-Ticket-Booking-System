-- Detached signatures for new documents. Existing issued PDFs remain untouched.
CREATE SEQUENCE public.signed_refund_number_seq;
CREATE SEQUENCE public.signed_reissue_number_seq;
CREATE TABLE public.receipt_signing_keys (
  key_id text PRIMARY KEY CHECK (key_id ~ '^[A-Za-z0-9_-]{8,80}$'),
  public_spki text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.signed_receipt_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_type text NOT NULL CHECK (document_type IN ('payment','refund')),
  payment_receipt_id uuid REFERENCES public.payment_receipts(id), refund_case_id uuid REFERENCES public.refund_cases(id),
  payment_id uuid NOT NULL REFERENCES public.payments(id), booking_id uuid NOT NULL REFERENCES public.bookings(id),
  customer_id uuid NOT NULL REFERENCES public.profiles(id), previous_id uuid REFERENCES public.signed_receipt_documents(id),
  legacy_reissue boolean NOT NULL DEFAULT false,
  receipt_number text NOT NULL UNIQUE, verification_token text NOT NULL UNIQUE DEFAULT
    (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
  snapshot jsonb NOT NULL, amount_paise bigint NOT NULL CHECK (amount_paise > 0), currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  verified_reference text NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','issued','revoked','superseded')),
  pdf_hash text CHECK (pdf_hash ~ '^[a-f0-9]{64}$'), signature text, key_id text REFERENCES public.receipt_signing_keys(key_id),
  algorithm text CHECK (algorithm = 'ECDSA-P256-SHA256'), schema_version integer CHECK (schema_version = 1),
  signed_at timestamptz, file_path text UNIQUE, issued_at timestamptz,
  lease_token uuid, next_retry_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((document_type='payment' AND payment_receipt_id IS NOT NULL AND refund_case_id IS NULL) OR
    (document_type='refund' AND refund_case_id IS NOT NULL AND payment_receipt_id IS NULL)),
  CHECK (state NOT IN ('issued','revoked','superseded') OR
    (pdf_hash IS NOT NULL AND signature IS NOT NULL AND key_id IS NOT NULL AND signed_at IS NOT NULL AND file_path IS NOT NULL AND issued_at IS NOT NULL))
);
CREATE UNIQUE INDEX signed_payment_first ON public.signed_receipt_documents(payment_receipt_id) WHERE previous_id IS NULL AND document_type='payment' AND NOT legacy_reissue;
CREATE UNIQUE INDEX signed_legacy_first ON public.signed_receipt_documents(payment_receipt_id) WHERE legacy_reissue;
CREATE UNIQUE INDEX signed_document_child ON public.signed_receipt_documents(previous_id) WHERE previous_id IS NOT NULL;
CREATE UNIQUE INDEX signed_refund_first ON public.signed_receipt_documents(refund_case_id) WHERE previous_id IS NULL AND document_type='refund';
CREATE INDEX signed_receipt_queue ON public.signed_receipt_documents(next_retry_at) WHERE state IN ('pending','processing');
CREATE TABLE public.receipt_document_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, document_id uuid NOT NULL REFERENCES public.signed_receipt_documents(id),
  actor_id uuid REFERENCES public.profiles(id), action text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.receipt_verification_limits (bucket text NOT NULL, minute timestamptz NOT NULL, hits integer NOT NULL,
  PRIMARY KEY(bucket,minute));
CREATE INDEX receipt_verification_expiry ON public.receipt_verification_limits(minute);
-- Signed originals are served only through authorized Edge Functions.
UPDATE storage.buckets SET public=false WHERE id='payment-receipts';
CREATE POLICY signed_receipts_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (bucket_id <> 'payment-receipts' OR name NOT LIKE 'signed/%')
  WITH CHECK (bucket_id <> 'payment-receipts' OR name NOT LIKE 'signed/%');
ALTER TABLE public.receipt_signing_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signed_receipt_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_document_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_verification_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.receipt_signing_keys, public.signed_receipt_documents, public.receipt_document_events,
  public.receipt_verification_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.receipt_signing_keys, public.signed_receipt_documents,
  public.receipt_document_events, public.receipt_verification_limits TO service_role;
REVOKE UPDATE ON public.receipt_signing_keys, public.receipt_document_events FROM service_role;
GRANT USAGE, SELECT ON SEQUENCE public.receipt_document_events_id_seq TO service_role;

CREATE FUNCTION private.guard_signed_document() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'DOCUMENT_DELETE_FORBIDDEN'; END IF;
  IF OLD.pdf_hash IS NOT NULL AND (NEW.pdf_hash IS DISTINCT FROM OLD.pdf_hash OR NEW.signature IS DISTINCT FROM OLD.signature
    OR NEW.key_id IS DISTINCT FROM OLD.key_id OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
    OR NEW.algorithm IS DISTINCT FROM OLD.algorithm OR NEW.schema_version IS DISTINCT FROM OLD.schema_version) THEN
    RAISE EXCEPTION 'IMMUTABLE_SIGNATURE'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.receipt_number IS DISTINCT FROM OLD.receipt_number OR
    NEW.verification_token IS DISTINCT FROM OLD.verification_token OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR
    NEW.payment_id IS DISTINCT FROM OLD.payment_id OR NEW.booking_id IS DISTINCT FROM OLD.booking_id OR
    NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.amount_paise IS DISTINCT FROM OLD.amount_paise OR
    NEW.currency IS DISTINCT FROM OLD.currency OR NEW.verified_reference IS DISTINCT FROM OLD.verified_reference OR
    NEW.document_type IS DISTINCT FROM OLD.document_type OR NEW.previous_id IS DISTINCT FROM OLD.previous_id OR NEW.legacy_reissue IS DISTINCT FROM OLD.legacy_reissue OR
    NEW.payment_receipt_id IS DISTINCT FROM OLD.payment_receipt_id OR NEW.refund_case_id IS DISTINCT FROM OLD.refund_case_id THEN
    RAISE EXCEPTION 'IMMUTABLE_DOCUMENT'; END IF;
  IF OLD.state IN ('issued','revoked','superseded') AND
    ((to_jsonb(NEW) - ARRAY['state','updated_at']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['state','updated_at']) OR
      NOT (NEW.state=OLD.state OR (OLD.state='issued' AND NEW.state IN ('revoked','superseded')))) THEN
    RAISE EXCEPTION 'IMMUTABLE_DOCUMENT'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_signed_document BEFORE UPDATE OR DELETE ON public.signed_receipt_documents
FOR EACH ROW EXECUTE FUNCTION private.guard_signed_document();

CREATE FUNCTION private.queue_payment_document() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payments%ROWTYPE;
BEGIN
  IF NEW.receipt_number IS NULL OR NEW.generation_state <> 'pending' THEN RETURN NEW; END IF;
  SELECT * INTO p FROM public.payments WHERE id=NEW.payment_id AND status='verified' AND gateway_provider='razorpay';
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO public.signed_receipt_documents(document_type,payment_receipt_id,payment_id,booking_id,customer_id,
    receipt_number,snapshot,amount_paise,currency,verified_reference)
  VALUES ('payment',NEW.id,p.id,p.booking_id,p.customer_id,NEW.receipt_number,NEW.snapshot,(p.amount*100)::bigint,p.currency,p.utr_number)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER queue_payment_document AFTER INSERT ON public.payment_receipts FOR EACH ROW EXECUTE FUNCTION private.queue_payment_document();
-- Queue unfinished historical jobs only. Previously issued PDFs remain legacy unsigned.
INSERT INTO public.signed_receipt_documents(document_type,payment_receipt_id,payment_id,booking_id,customer_id,
  receipt_number,snapshot,amount_paise,currency,verified_reference)
SELECT 'payment',r.id,p.id,p.booking_id,p.customer_id,r.receipt_number,r.snapshot,(p.amount*100)::bigint,p.currency,p.utr_number
FROM public.payment_receipts r JOIN public.payments p ON p.id=r.payment_id
WHERE r.receipt_number IS NOT NULL AND r.generation_state IN ('pending','processing') AND p.status='verified' AND p.gateway_provider='razorpay';

CREATE FUNCTION private.queue_refund_document() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payments%ROWTYPE; b public.bookings%ROWTYPE; original text; n text; seq bigint;
BEGIN
  IF NEW.status <> 'REFUNDED' OR OLD.status='REFUNDED' THEN RETURN NEW; END IF;
  SELECT * INTO p FROM public.payments WHERE id=NEW.payment_id;
  SELECT * INTO b FROM public.bookings WHERE id=NEW.booking_id;
  SELECT receipt_number INTO original FROM public.payment_receipts WHERE payment_id=p.id AND receipt_number IS NOT NULL LIMIT 1;
  seq := nextval('public.signed_refund_number_seq');
  n := 'YST-RFD-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD') || '-' || lpad(seq::text,greatest(6,length(seq::text)),'0');
  INSERT INTO public.signed_receipt_documents(document_type,refund_case_id,payment_id,booking_id,customer_id,receipt_number,
    snapshot,amount_paise,currency,verified_reference)
  VALUES ('refund',NEW.id,p.id,b.id,NEW.customer_id,n,jsonb_build_object('receiptNumber',n,'originalReceipt',original,
    'bookingReference',b.booking_reference,'paymentId',p.utr_number,'originalAmount',p.amount,
    'amount',NEW.approved_paise::numeric/100,'currency',NEW.currency,'refundReference',coalesce(NEW.gateway_refund_id,NEW.external_utr),
    'processedAt',NEW.processed_at,'refundMethod',NEW.method,'agencyName','YatraSetu Travels'),NEW.approved_paise,NEW.currency,
    coalesce(NEW.gateway_refund_id,NEW.external_utr)) ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER queue_refund_document AFTER UPDATE OF status ON public.refund_cases FOR EACH ROW EXECUTE FUNCTION private.queue_refund_document();
-- Earlier completed cases get a newly dated acknowledgement without changing the refund record.
WITH numbered AS MATERIALIZED (
  SELECT c.*, nextval('public.signed_refund_number_seq') AS n FROM public.refund_cases c
  WHERE c.status='REFUNDED' AND c.payment_id IS NOT NULL AND c.approved_paise>0
), pending AS (
  SELECT numbered.*, 'YST-RFD-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD') || '-' ||
    lpad(n::text,greatest(6,length(n::text)),'0') AS number FROM numbered
)
INSERT INTO public.signed_receipt_documents(document_type,refund_case_id,payment_id,booking_id,customer_id,receipt_number,
  snapshot,amount_paise,currency,verified_reference)
SELECT 'refund',c.id,p.id,b.id,c.customer_id,c.number,jsonb_build_object('receiptNumber',c.number,'originalReceipt',r.receipt_number,
  'bookingReference',b.booking_reference,'paymentId',p.utr_number,'originalAmount',p.amount,
  'amount',c.approved_paise::numeric/100,'currency',c.currency,'refundReference',coalesce(c.gateway_refund_id,c.external_utr),
  'processedAt',c.processed_at,'refundMethod',c.method,'agencyName','YatraSetu Travels'),c.approved_paise,c.currency,
  coalesce(c.gateway_refund_id,c.external_utr)
FROM pending c JOIN public.payments p ON p.id=c.payment_id JOIN public.bookings b ON b.id=c.booking_id
LEFT JOIN public.payment_receipts r ON r.payment_id=p.id AND r.receipt_number IS NOT NULL
WHERE coalesce(c.gateway_refund_id,c.external_utr) IS NOT NULL;

-- Prevent an older worker from publishing an unsigned new receipt during rollout.
CREATE FUNCTION private.require_signed_payment_document() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.generation_state='ready' AND OLD.generation_state IS DISTINCT FROM 'ready' AND NOT EXISTS (
    SELECT 1 FROM public.signed_receipt_documents d WHERE d.payment_receipt_id=NEW.id AND d.state='issued' AND d.file_path=NEW.file_path
  ) THEN RAISE EXCEPTION 'SIGNED_DOCUMENT_REQUIRED'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER require_signed_payment_document BEFORE UPDATE ON public.payment_receipts FOR EACH ROW EXECUTE FUNCTION private.require_signed_payment_document();

CREATE FUNCTION public.register_receipt_key(p_id text,p_spki text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.receipt_signing_keys(key_id,public_spki) VALUES(p_id,p_spki) ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.receipt_signing_keys WHERE key_id=p_id AND public_spki=p_spki) THEN RAISE EXCEPTION 'KEY_ID_CONFLICT'; END IF;
END; $$;
CREATE FUNCTION public.claim_signed_documents(p_limit integer DEFAULT 1) RETURNS SETOF public.signed_receipt_documents
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.signed_receipt_documents%ROWTYPE;
BEGIN
  FOR d IN SELECT * FROM public.signed_receipt_documents WHERE state IN ('pending','processing') AND next_retry_at<=now()
    ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT greatest(1,least(p_limit,10)) LOOP
    UPDATE public.signed_receipt_documents SET state='processing',lease_token=gen_random_uuid(),attempts=attempts+1,
      next_retry_at=now()+interval '5 minutes',updated_at=now() WHERE id=d.id RETURNING * INTO d;
    IF d.document_type='payment' AND d.previous_id IS NULL AND NOT d.legacy_reissue THEN
      UPDATE public.payment_receipts SET generation_state='processing',lease_token=d.lease_token,
        generation_attempts=generation_attempts+1,next_retry_at=d.next_retry_at WHERE id=d.payment_receipt_id AND generation_state IN ('pending','processing');
    END IF;
    RETURN NEXT d;
  END LOOP;
END; $$;
CREATE FUNCTION public.stage_signed_document(p_id uuid,p_lease uuid,p_hash text,p_signature text,p_key text,p_signed timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.signed_receipt_documents SET pdf_hash=p_hash,signature=p_signature,key_id=p_key,signed_at=p_signed,
    algorithm='ECDSA-P256-SHA256',schema_version=1,updated_at=now()
  WHERE id=p_id AND lease_token=p_lease AND state='processing' AND pdf_hash IS NULL;
  RETURN FOUND;
END; $$;
CREATE FUNCTION public.finish_signed_document(p_id uuid,p_lease uuid,p_path text,p_size integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.signed_receipt_documents%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.signed_receipt_documents WHERE id=p_id AND lease_token=p_lease AND state='processing' FOR UPDATE;
  IF NOT FOUND OR d.pdf_hash IS NULL OR p_size<1 OR p_path <> 'signed/' || d.id::text || '/' || d.receipt_number || '.pdf' THEN RETURN false; END IF;
  UPDATE public.signed_receipt_documents SET state='issued',file_path=p_path,issued_at=now(),lease_token=NULL,updated_at=now() WHERE id=d.id;
  IF d.document_type='payment' AND d.previous_id IS NULL AND NOT d.legacy_reissue THEN
    IF NOT public.finish_payment_receipt(d.payment_receipt_id,p_lease,p_path,p_size) THEN RAISE EXCEPTION 'RECEIPT_LEASE_LOST'; END IF;
  END IF;
  IF d.previous_id IS NOT NULL THEN UPDATE public.signed_receipt_documents SET state='superseded',updated_at=now() WHERE id=d.previous_id AND state='issued'; END IF;
  INSERT INTO public.receipt_document_events(document_id,action) VALUES(d.id,'issued');
  RETURN true;
END; $$;
CREATE FUNCTION public.retry_signed_document(p_id uuid,p_lease uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.signed_receipt_documents SET state='pending',lease_token=NULL,updated_at=now(),
    next_retry_at=now()+make_interval(secs=>least(3600,30*power(2,least(attempts,7))::integer))
  WHERE id=p_id AND lease_token=p_lease AND state='processing';
  IF FOUND THEN
    INSERT INTO public.receipt_document_events(document_id,action,reason)
      VALUES(p_id,'issuance_retry','Processing failed and was scheduled for retry');
  END IF;
END;
$$;
CREATE FUNCTION public.receipt_verify_rate(p_bucket text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; g integer; m timestamptz := date_trunc('minute',now());
BEGIN
  IF p_bucket !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  INSERT INTO public.receipt_verification_limits VALUES(p_bucket,m,1) ON CONFLICT(bucket,minute) DO UPDATE SET hits=receipt_verification_limits.hits+1 RETURNING hits INTO n;
  INSERT INTO public.receipt_verification_limits VALUES('global',m,1) ON CONFLICT(bucket,minute) DO UPDATE SET hits=receipt_verification_limits.hits+1 RETURNING hits INTO g;
  DELETE FROM public.receipt_verification_limits WHERE minute < m-interval '1 hour';
  RETURN n<=30 AND g<=1500;
END; $$;
CREATE FUNCTION public.manage_signed_document(p_actor uuid,p_action text,p_id uuid,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.signed_receipt_documents%ROWTYPE; n text; seq bigint; new_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.user_id=p_actor AND r.role='admin' AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  SELECT * INTO d FROM public.signed_receipt_documents WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  IF p_action='retry' AND d.state='pending' THEN
    UPDATE public.signed_receipt_documents SET next_retry_at=now(),updated_at=now() WHERE id=d.id; new_id:=d.id;
  ELSIF p_action='revoke' AND d.state='issued' THEN UPDATE public.signed_receipt_documents SET state='revoked',updated_at=now() WHERE id=d.id; new_id:=d.id;
  ELSIF p_action='reissue' AND d.state IN ('issued','revoked') THEN
    seq:=nextval('public.signed_reissue_number_seq');
    n:='YST-' || CASE WHEN d.document_type='payment' THEN 'RCP' ELSE 'RFD' END || '-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD') || '-' || lpad(seq::text,greatest(6,length(seq::text)),'0');
    INSERT INTO public.signed_receipt_documents(document_type,payment_receipt_id,refund_case_id,payment_id,booking_id,customer_id,previous_id,receipt_number,snapshot,amount_paise,currency,verified_reference)
      VALUES(d.document_type,d.payment_receipt_id,d.refund_case_id,d.payment_id,d.booking_id,d.customer_id,d.id,n,d.snapshot || jsonb_build_object('receiptNumber',n),d.amount_paise,d.currency,d.verified_reference) RETURNING id INTO new_id;
  ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
  INSERT INTO public.receipt_document_events(document_id,actor_id,action,reason) VALUES(new_id,p_actor,p_action,trim(p_reason));
  RETURN jsonb_build_object('id',new_id);
END; $$;
CREATE FUNCTION public.request_legacy_receipt_reissue(p_actor uuid,p_receipt uuid,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts%ROWTYPE; p public.payments%ROWTYPE; b public.bookings%ROWTYPE;
  n text; seq bigint; new_id uuid; snap jsonb; customer_name text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles a JOIN auth.users u ON u.id=a.user_id
    WHERE a.user_id=p_actor AND a.role='admin' AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  SELECT * INTO r FROM public.payment_receipts WHERE id=p_receipt FOR UPDATE;
  IF NOT FOUND OR r.file_path IS NULL OR (r.generation_state IS NOT NULL AND r.generation_state <> 'ready') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  SELECT * INTO p FROM public.payments WHERE id=r.payment_id AND status='verified'
    AND (gateway_provider='razorpay' OR gateway_provider IS NULL) AND utr_number ~ '^pay_[A-Za-z0-9]+$';
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.signed_receipt_documents WHERE payment_receipt_id=r.id) THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  seq:=nextval('public.signed_reissue_number_seq');
  n:='YST-RCP-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD') || '-' || lpad(seq::text,greatest(6,length(seq::text)),'0');
  SELECT * INTO b FROM public.bookings WHERE id=p.booking_id;
  SELECT full_name INTO customer_name FROM public.profiles WHERE id=p.customer_id;
  snap:=coalesce(r.snapshot,jsonb_build_object('bookingReference',b.booking_reference,'travelType',b.travel_type,
    'source',b.source,'destination',b.destination,'journeyDate',b.journey_date,'paymentId',p.utr_number,
    'customerName',customer_name,'paidAt',coalesce(p.gateway_paid_at,p.verified_at),'method',p.gateway_method,'amount',p.amount,'currency',p.currency));
  INSERT INTO public.signed_receipt_documents(document_type,payment_receipt_id,payment_id,booking_id,customer_id,legacy_reissue,
    receipt_number,snapshot,amount_paise,currency,verified_reference)
  VALUES('payment',r.id,p.id,p.booking_id,p.customer_id,true,n,snap || jsonb_build_object('receiptNumber',n),
    (p.amount*100)::bigint,p.currency,p.utr_number) RETURNING id INTO new_id;
  INSERT INTO public.receipt_document_events(document_id,actor_id,action,reason) VALUES(new_id,p_actor,'legacy_reissue',trim(p_reason));
  RETURN jsonb_build_object('id',new_id);
END; $$;
REVOKE ALL ON FUNCTION public.register_receipt_key(text,text),public.claim_signed_documents(integer),
  public.stage_signed_document(uuid,uuid,text,text,text,timestamptz),public.finish_signed_document(uuid,uuid,text,integer),
  public.retry_signed_document(uuid,uuid),public.receipt_verify_rate(text),public.manage_signed_document(uuid,text,uuid,text),
  public.request_legacy_receipt_reissue(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_receipt_key(text,text),public.claim_signed_documents(integer),
  public.stage_signed_document(uuid,uuid,text,text,text,timestamptz),public.finish_signed_document(uuid,uuid,text,integer),
  public.retry_signed_document(uuid,uuid),public.receipt_verify_rate(text),public.manage_signed_document(uuid,text,uuid,text),
  public.request_legacy_receipt_reissue(uuid,uuid,text) TO service_role;
