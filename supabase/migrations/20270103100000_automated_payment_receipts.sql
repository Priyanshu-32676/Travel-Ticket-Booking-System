-- Automated receipts reuse payment_receipts. Legacy uploaded rows are preserved.
ALTER TABLE public.payment_receipts
  ALTER COLUMN file_path DROP NOT NULL,
  ALTER COLUMN file_name DROP NOT NULL,
  ALTER COLUMN mime_type DROP NOT NULL,
  ALTER COLUMN file_size DROP NOT NULL,
  ADD COLUMN receipt_number text UNIQUE,
  ADD COLUMN snapshot jsonb,
  ADD COLUMN generated_at timestamptz,
  ADD COLUMN generation_state text,
  ADD COLUMN generation_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_retry_at timestamptz,
  ADD COLUMN lease_token uuid;
ALTER TABLE public.payment_receipts ADD CONSTRAINT receipt_generation_state_check
  CHECK (generation_state IS NULL OR generation_state IN ('pending','processing','ready'));
ALTER TABLE public.payment_receipts ADD CONSTRAINT automated_receipt_complete_check
  CHECK (receipt_number IS NULL OR (snapshot IS NOT NULL AND generation_state IS NOT NULL
    AND (generation_state <> 'ready' OR (file_path IS NOT NULL AND generated_at IS NOT NULL))));
CREATE UNIQUE INDEX one_automated_receipt_per_payment ON public.payment_receipts(payment_id)
  WHERE receipt_number IS NOT NULL;
CREATE INDEX receipt_generation_queue ON public.payment_receipts(next_retry_at)
  WHERE generation_state IN ('pending','processing');
CREATE SEQUENCE public.payment_receipt_number_seq;
REVOKE ALL ON SEQUENCE public.payment_receipt_number_seq FROM PUBLIC, anon, authenticated;

ALTER TABLE public.payments ADD COLUMN gateway_method text;
ALTER TABLE public.payments ADD COLUMN gateway_paid_at timestamptz;

-- Receipt identity and the original payment snapshot cannot be rewritten.
CREATE FUNCTION private.guard_automated_receipt() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.receipt_number IS NOT NULL AND (
    NEW.receipt_number IS DISTINCT FROM OLD.receipt_number OR NEW.payment_id IS DISTINCT FROM OLD.payment_id
    OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR
    (OLD.generation_state = 'ready' AND NEW IS DISTINCT FROM OLD)
  ) THEN RAISE EXCEPTION 'IMMUTABLE_RECEIPT'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_automated_receipt BEFORE UPDATE ON public.payment_receipts
FOR EACH ROW EXECUTE FUNCTION private.guard_automated_receipt();

-- Only the gateway adapter may call this wrapper after fetching the captured payment.
CREATE FUNCTION public.record_captured_razorpay_payment(
  p_order_id text, p_payment_id text, p_amount_paise bigint, p_currency text,
  p_method text, p_paid_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb; pid uuid; p public.payments%ROWTYPE; b public.bookings%ROWTYPE;
  q public.quotations%ROWTYPE; a public.agency_settings%ROWTYPE;
  customer_email text; customer_name text; n text; seq bigint; stamp timestamptz := now();
BEGIN
  result := public.capture_razorpay_payment(p_order_id, p_payment_id, p_amount_paise, p_currency);
  pid := (result->>'payment_id')::uuid;
  SELECT * INTO p FROM public.payments WHERE id = pid FOR UPDATE;
  IF NOT FOUND OR p.gateway_provider <> 'razorpay' OR p.status <> 'verified' THEN
    RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED';
  END IF;
  PERFORM public.sync_razorpay_attempt(p_order_id,p_payment_id,p_amount_paise,p_currency,'captured',p_method,coalesce(p_paid_at,stamp));
  IF EXISTS (SELECT 1 FROM public.payment_receipts WHERE payment_id = pid AND receipt_number IS NOT NULL) THEN
    RETURN result;
  END IF;
  UPDATE public.payments SET
    gateway_method = CASE WHEN p_method IN ('upi','card','netbanking','wallet','emi','paylater') THEN p_method ELSE NULL END,
    gateway_paid_at = coalesce(p_paid_at, p.verified_at, stamp) WHERE id = pid RETURNING * INTO p;
  SELECT * INTO b FROM public.bookings WHERE id = p.booking_id;
  SELECT * INTO q FROM public.quotations WHERE id = p.quotation_id;
  SELECT * INTO a FROM public.agency_settings ORDER BY updated_at DESC LIMIT 1;
  SELECT u.email, pr.full_name INTO customer_email, customer_name
    FROM auth.users u JOIN public.profiles pr ON pr.id = u.id WHERE u.id = p.customer_id;
  seq := nextval('public.payment_receipt_number_seq');
  n := 'YST-RCP-' || to_char(stamp AT TIME ZONE 'Asia/Kolkata','YYYY') || '-' ||
    lpad(seq::text, greatest(6,length(seq::text)), '0');
  INSERT INTO public.payment_receipts(payment_id, receipt_number, snapshot, generation_state, next_retry_at)
  VALUES (pid, n, jsonb_build_object(
    'receiptNumber', n, 'generatedAt', stamp, 'customerName', customer_name, 'customerEmail', customer_email,
    'bookingReference', b.booking_reference, 'travelType', b.travel_type, 'source', b.source,
    'destination', b.destination, 'journeyDate', b.journey_date, 'passengerCount', b.passenger_count,
    'bookingAmount', q.amount, 'serviceCharge', q.service_charge, 'amount', p.amount, 'currency', p.currency,
    'method', p.gateway_method, 'paymentId', p_payment_id, 'orderId', p_order_id,
    'paidAt', p.gateway_paid_at, 'verificationReference', n,
    'agencyName', a.agency_name, 'agencyAddress', a.address, 'agencyPhone', a.phone,
    'agencyEmail', a.email, 'logoPath', a.logo_path
  ), 'pending', now());
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.record_captured_razorpay_payment(text,text,bigint,text,text,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_captured_razorpay_payment(text,text,bigint,text,text,timestamptz) TO service_role;
REVOKE EXECUTE ON FUNCTION public.capture_razorpay_payment(text,text,bigint,text) FROM service_role;

CREATE FUNCTION public.claim_payment_receipts(p_limit integer DEFAULT 5) RETURNS SETOF public.payment_receipts
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH candidates AS (
    SELECT id FROM public.payment_receipts
    WHERE generation_state IN ('pending','processing') AND next_retry_at <= now()
    ORDER BY next_retry_at, id FOR UPDATE SKIP LOCKED LIMIT greatest(1,least(p_limit,10))
  )
  UPDATE public.payment_receipts r SET generation_state = 'processing', lease_token = gen_random_uuid(),
    generation_attempts = r.generation_attempts + 1, next_retry_at = now() + interval '5 minutes'
  FROM candidates c WHERE r.id = c.id RETURNING r.*;
$$;
CREATE FUNCTION public.finish_payment_receipt(p_id uuid, p_lease uuid, p_path text, p_size integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.payment_receipts%ROWTYPE; p public.payments%ROWTYPE; b public.bookings%ROWTYPE;
BEGIN
  UPDATE public.payment_receipts SET generation_state = 'ready', file_path = p_path, file_name = 'receipt.pdf',
    mime_type = 'application/pdf', file_size = p_size, generated_at = now(), lease_token = NULL, next_retry_at = NULL
  WHERE id = p_id AND lease_token = p_lease AND generation_state = 'processing' RETURNING * INTO r;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO p FROM public.payments WHERE id = r.payment_id;
  SELECT * INTO b FROM public.bookings WHERE id = p.booking_id;
  PERFORM private.notify_user(b.customer_id, b.id, 'Digital receipt available',
    'Payment of INR ' || p.amount::text || ' for booking ' || b.booking_reference || ' has been received successfully. Your digital receipt is available.');
  PERFORM private.enqueue_email_event('PAYMENT_RECEIPT_READY', b.id, b.customer_id, r.id::text, 'PAYMENT_RECEIPT_READY:' || r.id::text);
  RETURN true;
END;
$$;
CREATE FUNCTION public.retry_payment_receipt(p_id uuid, p_lease uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.payment_receipts SET generation_state = 'pending', lease_token = NULL,
    next_retry_at = now() + make_interval(secs => least(3600, 30 * power(2, least(generation_attempts, 7))::integer))
  WHERE id = p_id AND lease_token = p_lease AND generation_state = 'processing';
$$;
REVOKE ALL ON FUNCTION public.claim_payment_receipts(integer), public.finish_payment_receipt(uuid,uuid,text,integer),
  public.retry_payment_receipt(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_payment_receipts(integer), public.finish_payment_receipt(uuid,uuid,text,integer),
  public.retry_payment_receipt(uuid,uuid) TO service_role;
-- Existing private bucket and SELECT policies remain in force. No client write grants are added.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('payment-receipts','payment-receipts',false,10485760,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO NOTHING;

UPDATE storage.buckets SET public = false WHERE id = 'payment-receipts';
REVOKE ALL ON public.payment_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT (id,payment_id,file_path,file_name,mime_type,file_size,uploaded_at,receipt_number,generated_at,generation_state)
  ON public.payment_receipts TO authenticated;

-- Disable all manual payment mutation entry points while preserving historical data.
REVOKE EXECUTE ON FUNCTION public.start_payment_verification(uuid), public.verify_payment(uuid,boolean),
  public.reject_payment(uuid,text), public.finalize_payment_submission(uuid,uuid,uuid,numeric,text,text,text,text,text,integer)
  FROM PUBLIC, anon, authenticated;

-- Require an explicitly accepted, unexpired INR quotation before reserving an order.
CREATE OR REPLACE FUNCTION public.reserve_razorpay_order(p_customer_id uuid, p_booking_id uuid, p_quotation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.bookings%ROWTYPE; q public.quotations%ROWTYPE; o public.razorpay_orders%ROWTYPE; fresh boolean := false;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.customer_id IS DISTINCT FROM p_customer_id THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  IF b.status NOT IN ('payment_pending','payment_rejected') THEN RAISE EXCEPTION 'INVALID_STATUS_TRANSITION'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id AND booking_id = b.id;
  IF NOT FOUND OR q.status <> 'accepted' OR q.currency <> 'INR' OR q.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED_OR_NOT_ACCEPTED';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payments WHERE booking_id = b.id AND status IN ('submitted','under_verification','verified')) THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_EXISTS';
  END IF;
  IF b.status = 'payment_rejected' THEN
    UPDATE public.bookings SET status = 'payment_pending' WHERE id = b.id;
    PERFORM private.log_booking_status(b.id,b.status,'payment_pending',p_customer_id,'Razorpay payment retry');
  END IF;
  SELECT * INTO o FROM public.razorpay_orders WHERE booking_id = b.id;
  IF NOT FOUND THEN
    INSERT INTO public.razorpay_orders(booking_id,quotation_id,customer_id,amount_paise,currency)
    VALUES (b.id,q.id,p_customer_id,(q.total_amount * 100)::bigint,q.currency) RETURNING * INTO o;
    fresh := true;
  ELSIF o.quotation_id <> q.id THEN RAISE EXCEPTION 'ORDER_MISMATCH';
  END IF;
  RETURN to_jsonb(o) || jsonb_build_object('fresh',fresh);
END;
$$;
CREATE OR REPLACE FUNCTION public.send_quotation(p_quotation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a uuid := auth.uid(); q public.quotations%ROWTYPE; b public.bookings%ROWTYPE;
BEGIN
  IF a IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = q.booking_id FOR UPDATE;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF b.assigned_admin_id IS DISTINCT FROM a THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  IF q.status <> 'draft' OR b.status <> 'under_review' OR q.currency <> 'INR' THEN RAISE EXCEPTION 'INVALID_STATUS_TRANSITION'; END IF;
  IF q.valid_until <= clock_timestamp() THEN RAISE EXCEPTION 'QUOTATION_EXPIRED'; END IF;
  UPDATE public.quotations SET status = 'sent', collector_admin_id = a,
    collector_account_name = NULL, collector_upi_id = NULL, collector_qr_path = NULL WHERE id = q.id;
  UPDATE public.bookings SET status = 'quotation_sent' WHERE id = b.id;
  PERFORM private.log_booking_status(b.id,b.status,'quotation_sent',a,'Quotation sent');
  PERFORM private.notify_user(b.customer_id,b.id,'Quotation Received','A quotation for ' || b.booking_reference || ' is ready for your review.');
  PERFORM private.log_audit(a,'SEND_QUOTATION','quotations',q.id,jsonb_build_object('booking_id',b.id));
  RETURN jsonb_build_object('quotation_id',q.id,'booking_id',b.id,'status','quotation_sent');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.finalize_payment_submission(uuid,uuid,uuid,numeric,text,text,text,text,text,integer) FROM service_role;
-- Restrict legacy QR writes and direct payment mutations through existing RPCs.
REVOKE EXECUTE ON FUNCTION public.reserve_razorpay_order(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_razorpay_order(uuid,uuid,uuid) TO service_role;

CREATE TABLE public.razorpay_payment_attempts (
  gateway_payment_id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES public.razorpay_orders(gateway_order_id),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL CHECK (currency = 'INR'),
  method text,
  gateway_status text NOT NULL CHECK (gateway_status IN ('created','authorized','captured','failed')),
  gateway_created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.razorpay_payment_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.razorpay_payment_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.razorpay_payment_attempts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.razorpay_payment_attempts TO service_role;
CREATE POLICY attempt_read ON public.razorpay_payment_attempts FOR SELECT TO authenticated USING (
  (customer_id = auth.uid() AND private.is_customer()) OR
  private.is_admin()
);
CREATE FUNCTION public.sync_razorpay_attempt(p_order text, p_payment text, p_amount bigint, p_currency text,
  p_status text, p_method text, p_created timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.razorpay_orders%ROWTYPE; previous text;
BEGIN
  SELECT * INTO o FROM public.razorpay_orders WHERE gateway_order_id = p_order FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF o.amount_paise IS DISTINCT FROM p_amount OR o.currency IS DISTINCT FROM p_currency OR p_payment IS NULL OR p_payment !~ '^pay_[A-Za-z0-9]+$' OR p_status IS NULL
    OR p_status NOT IN ('created','authorized','captured','failed') THEN RAISE EXCEPTION 'PAYMENT_MISMATCH'; END IF;
  IF p_status = 'captured' AND NOT EXISTS (SELECT 1 FROM public.payments
    WHERE utr_number = p_payment AND gateway_provider = 'razorpay' AND status = 'verified' AND booking_id = o.booking_id)
    THEN RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED'; END IF;
  SELECT gateway_status INTO previous FROM public.razorpay_payment_attempts WHERE gateway_payment_id = p_payment;
  INSERT INTO public.razorpay_payment_attempts(gateway_payment_id,order_id,booking_id,customer_id,amount_paise,currency,method,gateway_status,gateway_created_at)
  VALUES (p_payment,p_order,o.booking_id,o.customer_id,p_amount,p_currency,
    CASE WHEN p_method IN ('upi','card','netbanking','wallet','emi','paylater') THEN p_method ELSE NULL END,p_status,p_created)
  ON CONFLICT(gateway_payment_id) DO UPDATE SET gateway_status = EXCLUDED.gateway_status,
    method = EXCLUDED.method, updated_at = now()
    WHERE razorpay_payment_attempts.order_id = p_order AND razorpay_payment_attempts.gateway_status <> 'captured';
  IF p_status = 'failed' AND previous IS DISTINCT FROM 'failed' AND previous IS DISTINCT FROM 'captured' THEN
    PERFORM private.notify_user(o.customer_id,o.booking_id,'Payment attempt unsuccessful',
      'A payment attempt was unsuccessful. Check your booking payment status before retrying.');
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_razorpay_attempt(text,text,bigint,text,text,text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_razorpay_attempt(text,text,bigint,text,text,text,timestamptz) TO service_role;

-- Refund state is independent of the original verified payment and receipt.
ALTER TABLE public.payments ADD COLUMN gateway_refunded_paise bigint NOT NULL DEFAULT 0 CHECK (gateway_refunded_paise >= 0),
  ADD COLUMN gateway_refund_state text CHECK (gateway_refund_state IN ('processing','partial','refunded','failed')),
  ADD COLUMN gateway_refund_last_state text CHECK (gateway_refund_last_state IN ('processing','processed','failed'));
CREATE FUNCTION public.sync_razorpay_refund(p_payment text, p_amount bigint, p_state text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.payments%ROWTYPE; r public.refunds%ROWTYPE; b public.bookings%ROWTYPE;
BEGIN
  SELECT * INTO p FROM public.payments WHERE utr_number = p_payment AND gateway_provider = 'razorpay' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF p_amount < 0 OR p_amount > (p.amount * 100)::bigint OR p_state NOT IN ('processing','partial','refunded','failed') THEN
    RAISE EXCEPTION 'REFUND_MISMATCH';
  END IF;
  IF p_amount < p.gateway_refunded_paise THEN
    IF p_state IN ('processing','failed') THEN
      UPDATE public.payments SET gateway_refund_last_state = p_state WHERE id = p.id;
    END IF;
    RETURN;
  END IF;
  UPDATE public.payments SET gateway_refunded_paise = p_amount,
    gateway_refund_last_state = CASE WHEN p_state IN ('partial','refunded') THEN 'processed' ELSE p_state END,
    gateway_refund_state =
    CASE WHEN p_amount = (p.amount * 100)::bigint THEN 'refunded'
      WHEN p_amount > 0 THEN 'partial' ELSE p_state END WHERE id = p.id;
  -- Complete an existing authorized full-refund workflow only after gateway confirmation.
  IF p_state = 'refunded' AND p_amount = (p.amount * 100)::bigint THEN
    SELECT * INTO r FROM public.refunds WHERE payment_id = p.id;
    IF FOUND THEN
      SELECT * INTO b FROM public.bookings WHERE id = r.booking_id FOR UPDATE;
      SELECT * INTO r FROM public.refunds WHERE id = r.id FOR UPDATE;
      IF b.status = 'refund_processing' AND r.completed_at IS NULL AND r.amount_due = p.amount THEN
        UPDATE public.refunds SET refund_amount = p.amount, refund_date = (now() AT TIME ZONE 'Asia/Kolkata')::date,
          completed_at = now() WHERE id = r.id;
        UPDATE public.bookings SET status = 'refunded' WHERE id = b.id;
        PERFORM private.log_booking_status(b.id,b.status,'refunded',r.initiated_by,'Razorpay confirmed full refund');
        PERFORM private.notify_user(b.customer_id,b.id,'Refund completed','Your refund for ' || b.booking_reference || ' has been confirmed by Razorpay.');
      END IF;
    END IF;
  END IF;
  IF p.gateway_refunded_paise IS DISTINCT FROM p_amount OR p.gateway_refund_state IS DISTINCT FROM p_state THEN
    PERFORM private.log_audit(p.customer_id,'SYNC_RAZORPAY_REFUND','payments',p.id,
      jsonb_build_object('refunded_paise',p_amount,'state',p_state));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_razorpay_refund(text,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_razorpay_refund(text,bigint,text) TO service_role;

-- Preserve visibility of previously captured gateway payments in the new history.
INSERT INTO public.razorpay_payment_attempts(gateway_payment_id,order_id,booking_id,customer_id,
  amount_paise,currency,method,gateway_status,gateway_created_at)
SELECT o.gateway_payment_id,o.gateway_order_id,o.booking_id,o.customer_id,o.amount_paise,o.currency,
  p.gateway_method,'captured',coalesce(p.verified_at,p.created_at,o.created_at)
FROM public.razorpay_orders o JOIN public.payments p ON p.id = o.payment_id
WHERE o.state = 'captured' AND o.gateway_payment_id IS NOT NULL AND o.gateway_order_id IS NOT NULL
ON CONFLICT (gateway_payment_id) DO NOTHING;

-- The caller's RLS applies to every joined table. Admin and customer scopes are explicit.
CREATE FUNCTION public.payment_history(p_admin boolean DEFAULT false, p_search text DEFAULT '',
  p_status text DEFAULT '', p_from date DEFAULT NULL, p_to date DEFAULT NULL,
  p_sort text DEFAULT 'newest', p_page integer DEFAULT 1)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE result jsonb; term text := left(trim(coalesce(p_search,'')),100); page_no integer := greatest(1,least(coalesce(p_page,1),100000));
BEGIN
  IF auth.uid() IS NULL OR (p_admin AND NOT private.is_admin()) OR (NOT p_admin AND NOT private.is_customer()) THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE';
  END IF;
  IF p_status NOT IN ('','captured','authorized','created','failed','partial','refunded','refund_processing','refund_failed')
    OR p_sort NOT IN ('newest','oldest','amount_high','amount_low') THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;
  WITH matches AS (
    SELECT a.gateway_payment_id, a.order_id, a.booking_id, b.booking_reference, b.source, b.destination,
      b.travel_type, CASE WHEN p_admin THEN pr.full_name ELSE NULL END AS customer_name,
      a.amount_paise, a.currency, a.method, a.gateway_status, a.gateway_created_at,
      p.gateway_refund_state, p.gateway_refund_last_state, p.gateway_refunded_paise, r.id AS receipt_id, r.receipt_number, r.generation_state
    FROM public.razorpay_payment_attempts a JOIN public.bookings b ON b.id = a.booking_id
    LEFT JOIN public.profiles pr ON pr.id = a.customer_id AND p_admin
    LEFT JOIN public.payments p ON p.utr_number = a.gateway_payment_id AND p.gateway_provider = 'razorpay'
    LEFT JOIN public.payment_receipts r ON r.payment_id = p.id AND r.receipt_number IS NOT NULL
    WHERE (p_admin OR a.customer_id = auth.uid())
      AND (term = '' OR position(lower(term) in lower(concat_ws(' ',b.booking_reference,b.source,b.destination,
        a.gateway_payment_id, a.order_id,r.receipt_number, CASE WHEN p_admin THEN pr.full_name END))) > 0)
      AND (p_from IS NULL OR a.gateway_created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND (p_to IS NULL OR a.gateway_created_at < ((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
      AND (p_status = '' OR a.gateway_status = p_status OR (p_status IN ('partial','refunded') AND p.gateway_refund_state = p_status)
        OR (p_status = 'refund_processing' AND p.gateway_refund_state = 'processing')
        OR (p_status = 'refund_failed' AND p.gateway_refund_state = 'failed'))
  ), ranked AS (
    SELECT *, row_number() OVER (ORDER BY
      CASE WHEN p_sort = 'amount_high' THEN amount_paise END DESC,
      CASE WHEN p_sort = 'amount_low' THEN amount_paise END ASC,
      CASE WHEN p_sort = 'oldest' THEN gateway_created_at END ASC,
      gateway_created_at DESC, gateway_payment_id) AS rn FROM matches
  )
  SELECT jsonb_build_object('total',(SELECT count(*) FROM ranked),'rows',coalesce(
    (SELECT jsonb_agg(to_jsonb(x) - 'rn' ORDER BY rn) FROM
      (SELECT * FROM ranked WHERE rn > (page_no - 1) * 15 AND rn <= page_no * 15) x),'[]'::jsonb)) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.payment_history(boolean,text,text,date,date,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_history(boolean,text,text,date,date,text,integer) TO authenticated;
CREATE FUNCTION public.payment_monitoring() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  RETURN jsonb_build_object(
    'captured',(SELECT count(*) FROM public.payments WHERE gateway_provider = 'razorpay' AND status = 'verified'),
    'pending',(SELECT count(*) FROM public.razorpay_payment_attempts WHERE gateway_status IN ('created','authorized')),
    'failed',(SELECT count(*) FROM public.razorpay_payment_attempts WHERE gateway_status = 'failed'),
    'refunded',(SELECT count(*) FROM public.payments WHERE gateway_provider = 'razorpay' AND gateway_refund_state IN ('partial','refunded')),
    'processing',(SELECT count(*) FROM public.bookings WHERE status = 'payment_verified'),
    'receipts',(SELECT count(*) FROM public.payment_receipts WHERE generation_state = 'ready')
  );
END;
$$;
REVOKE ALL ON FUNCTION public.payment_monitoring() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_monitoring() TO authenticated;
