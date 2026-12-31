-- Service-only migration ledger. Original payment and receipt rows remain intact.
CREATE TABLE public.historical_receipt_jobs (
  payment_id uuid PRIMARY KEY REFERENCES public.payments(id),
  original_receipt_id uuid REFERENCES public.payment_receipts(id),
  document_id uuid REFERENCES public.signed_receipt_documents(id),
  outcome text NOT NULL CHECK (outcome IN ('queued','skipped','failed')),
  reason text NOT NULL, attempts integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.historical_receipt_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES public.payments(id), outcome text NOT NULL,
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.historical_receipt_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historical_receipt_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.historical_receipt_jobs, public.historical_receipt_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.historical_receipt_jobs TO service_role;
GRANT SELECT, INSERT ON public.historical_receipt_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.historical_receipt_events_id_seq TO service_role;

-- Assigning metadata to an existing legacy upload does not publish a new file.
CREATE OR REPLACE FUNCTION private.require_signed_payment_document() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.receipt_number IS NULL AND OLD.file_path IS NOT NULL AND NEW.file_path=OLD.file_path
    AND NEW.receipt_number IS NOT NULL AND NEW.generation_state='ready' THEN RETURN NEW; END IF;
  IF NEW.generation_state='ready' AND OLD.generation_state IS DISTINCT FROM 'ready' AND NOT EXISTS (
    SELECT 1 FROM public.signed_receipt_documents d WHERE d.payment_receipt_id=NEW.id
      AND d.state='issued' AND d.file_path=NEW.file_path
  ) THEN RAISE EXCEPTION 'SIGNED_DOCUMENT_REQUIRED'; END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION public.scan_historical_receipts(p_after uuid, p_limit integer)
RETURNS TABLE(id uuid,status text,gateway_provider text,reference text,amount_paise bigint,currency text,has_document boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id,p.status::text,p.gateway_provider,p.utr_number,(p.amount*100)::bigint,p.currency,
    EXISTS(SELECT 1 FROM public.signed_receipt_documents d WHERE d.payment_id=p.id AND d.document_type='payment')
  FROM public.payments p WHERE p_after IS NULL OR p.id>p_after
  ORDER BY p.id LIMIT greatest(1,least(p_limit,50))
$$;

CREATE FUNCTION public.record_historical_receipt_result(p_payment uuid,p_outcome text,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_outcome NOT IN ('skipped','failed') OR length(p_reason) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_RESULT'; END IF;
  INSERT INTO public.historical_receipt_jobs(payment_id,outcome,reason) VALUES(p_payment,p_outcome,p_reason)
    ON CONFLICT(payment_id) DO UPDATE SET outcome=excluded.outcome,reason=excluded.reason,
      attempts=historical_receipt_jobs.attempts+1,updated_at=now()
    WHERE historical_receipt_jobs.document_id IS NULL;
  INSERT INTO public.historical_receipt_events(payment_id,outcome,reason) VALUES(p_payment,p_outcome,p_reason);
END; $$;

-- Only the trusted Edge Function may call this after a read-only Razorpay lookup.
CREATE FUNCTION public.queue_historical_receipt(p_payment uuid,p_reference text,p_amount bigint,p_currency text,p_paid_at timestamptz,p_method text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payments%ROWTYPE; r public.payment_receipts%ROWTYPE; b public.bookings%ROWTYPE;
  n text; seq bigint; doc uuid; snap jsonb; customer_name text; original uuid;
BEGIN
  SELECT * INTO p FROM public.payments WHERE id=p_payment FOR UPDATE;
  IF NOT FOUND OR p.status<>'verified' OR (p.gateway_provider IS NOT NULL AND p.gateway_provider<>'razorpay')
    OR p.utr_number IS DISTINCT FROM p_reference OR p_reference !~ '^pay_[A-Za-z0-9]+$'
    OR (p.amount*100)::bigint<>p_amount OR p.currency<>p_currency OR p_amount<=0 OR p_paid_at IS NULL
    THEN RAISE EXCEPTION 'PAYMENT_MISMATCH'; END IF;
  IF EXISTS(SELECT 1 FROM public.signed_receipt_documents WHERE payment_id=p.id AND document_type='payment') THEN
    RETURN 'already_registered';
  END IF;
  SELECT * INTO r FROM public.payment_receipts WHERE payment_id=p.id
    ORDER BY (receipt_number IS NOT NULL) DESC,uploaded_at DESC LIMIT 1;
  original:=r.id;
  SELECT * INTO b FROM public.bookings WHERE id=p.booking_id;
  SELECT full_name INTO customer_name FROM public.profiles WHERE id=p.customer_id;
  seq:=nextval('public.payment_receipt_number_seq');
  n:='YST-RCP-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY') || '-' ||
    lpad(seq::text,greatest(6,length(seq::text)),'0');
  snap:=jsonb_build_object('receiptNumber',n,'customerName',customer_name,'bookingReference',b.booking_reference,
    'travelType',b.travel_type,'source',b.source,'destination',b.destination,'journeyDate',b.journey_date,
    'paymentId',p.utr_number,'paidAt',coalesce(p.gateway_paid_at,p_paid_at,p.verified_at),
    'method',coalesce(p.gateway_method,p_method),'amount',p.amount,'currency',p.currency);
  IF r.id IS NULL THEN
    -- A receipt identity for previously verified payments without a stored PDF.
    INSERT INTO public.payment_receipts(payment_id,receipt_number,snapshot,generation_state,next_retry_at)
      VALUES(p.id,n,snap,'pending',now()) RETURNING * INTO r;
    SELECT id INTO doc FROM public.signed_receipt_documents WHERE payment_receipt_id=r.id LIMIT 1;
  ELSIF r.receipt_number IS NULL THEN
    -- Add a discoverable identity without changing the original stored file.
    UPDATE public.payment_receipts SET receipt_number=n,snapshot=snap,generation_state='ready',
      generated_at=uploaded_at WHERE id=r.id RETURNING * INTO r;
  END IF;
  IF doc IS NULL THEN
    INSERT INTO public.signed_receipt_documents(document_type,payment_receipt_id,payment_id,booking_id,customer_id,
      legacy_reissue,receipt_number,snapshot,amount_paise,currency,verified_reference)
    VALUES('payment',r.id,p.id,p.booking_id,p.customer_id,original IS NOT NULL,n,snap,p_amount,p_currency,p_reference)
      RETURNING id INTO doc;
  END IF;
  INSERT INTO public.historical_receipt_jobs(payment_id,original_receipt_id,document_id,outcome,reason)
    VALUES(p.id,original,doc,'queued','gateway_capture_verified')
    ON CONFLICT(payment_id) DO UPDATE SET original_receipt_id=excluded.original_receipt_id,document_id=excluded.document_id,
      outcome='queued',reason=excluded.reason,attempts=historical_receipt_jobs.attempts+1,updated_at=now();
  INSERT INTO public.historical_receipt_events(payment_id,outcome,reason) VALUES(p.id,'queued','gateway_capture_verified');
  INSERT INTO public.receipt_document_events(document_id,action,reason) VALUES(doc,'historical_migration','Verified gateway capture');
  RETURN 'queued';
END; $$;
-- Historical issuance must not send a new email or notification.
CREATE OR REPLACE FUNCTION public.finish_signed_document(p_id uuid,p_lease uuid,p_path text,p_size integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.signed_receipt_documents%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.signed_receipt_documents WHERE id=p_id AND lease_token=p_lease AND state='processing' FOR UPDATE;
  IF NOT FOUND OR d.pdf_hash IS NULL OR p_size<1 OR p_path <> 'signed/' || d.id::text || '/' || d.receipt_number || '.pdf' THEN RETURN false; END IF;
  UPDATE public.signed_receipt_documents SET state='issued',file_path=p_path,issued_at=now(),lease_token=NULL,updated_at=now() WHERE id=d.id;
  IF d.document_type='payment' AND d.previous_id IS NULL AND NOT d.legacy_reissue THEN
    IF EXISTS(SELECT 1 FROM public.historical_receipt_jobs WHERE document_id=d.id) THEN
      UPDATE public.payment_receipts SET generation_state='ready',file_path=p_path,file_name='receipt.pdf',
        mime_type='application/pdf',file_size=p_size,generated_at=now(),lease_token=NULL,next_retry_at=NULL
        WHERE id=d.payment_receipt_id AND lease_token=p_lease AND generation_state='processing';
      IF NOT FOUND THEN RAISE EXCEPTION 'RECEIPT_LEASE_LOST'; END IF;
    ELSIF NOT public.finish_payment_receipt(d.payment_receipt_id,p_lease,p_path,p_size) THEN
      RAISE EXCEPTION 'RECEIPT_LEASE_LOST';
    END IF;
  END IF;
  IF d.previous_id IS NOT NULL THEN UPDATE public.signed_receipt_documents SET state='superseded',updated_at=now() WHERE id=d.previous_id AND state='issued'; END IF;
  INSERT INTO public.receipt_document_events(document_id,action) VALUES(d.id,'issued');
  RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.scan_historical_receipts(uuid,integer),
  public.record_historical_receipt_result(uuid,text,text),public.queue_historical_receipt(uuid,text,bigint,text,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scan_historical_receipts(uuid,integer),
  public.record_historical_receipt_result(uuid,text,text),public.queue_historical_receipt(uuid,text,bigint,text,timestamptz,text)
  TO service_role;
