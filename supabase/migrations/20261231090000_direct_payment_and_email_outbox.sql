-- 20261231090000_direct_payment_and_email_outbox.sql
-- Phase 10A: Direct Quotation Payment & Phase 10E: Transactional Email Outbox

-- 1. Transactional Email Outbox (server-only)
CREATE TABLE public.email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  booking_id UUID NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_reference TEXT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT NULL,
  provider_message_id TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_email_outbox_pending ON public.email_outbox (status, next_retry_at) WHERE status IN ('pending', 'failed');

ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_outbox FROM PUBLIC, anon, authenticated;

-- 2. Helper to enqueue email events idempotently
CREATE OR REPLACE FUNCTION private.enqueue_email_event(
  p_event_type TEXT,
  p_booking_id UUID,
  p_recipient_user_id UUID,
  p_event_reference TEXT,
  p_idempotency_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.email_outbox (event_type, booking_id, recipient_user_id, event_reference, idempotency_key)
  VALUES (p_event_type, p_booking_id, p_recipient_user_id, p_event_reference, p_idempotency_key)
  ON CONFLICT (idempotency_key) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION private.enqueue_email_event(TEXT, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- 3. Trigger on booking_status_history to enqueue status-based customer emails atomically
CREATE OR REPLACE FUNCTION private.trg_enqueue_status_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cust UUID;
  v_event TEXT;
BEGIN
  SELECT customer_id INTO v_cust FROM public.bookings WHERE id = NEW.booking_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_event := CASE NEW.new_status
    WHEN 'request_submitted' THEN 'BOOKING_REQUEST_RECEIVED'
    WHEN 'quotation_sent' THEN 'QUOTATION_RECEIVED'
    WHEN 'receipt_submitted' THEN 'PAYMENT_RECEIPT_SUBMITTED'
    WHEN 'payment_verified' THEN 'PAYMENT_VERIFIED'
    WHEN 'payment_rejected' THEN 'PAYMENT_REJECTED'
    WHEN 'confirmed' THEN 'BOOKING_CONFIRMED'
    WHEN 'cancelled' THEN 'BOOKING_CANCELLED'
    WHEN 'refund_processing' THEN 'REFUND_INITIATED'
    WHEN 'refunded' THEN 'REFUND_COMPLETED'
    ELSE NULL
  END;

  IF v_event IS NOT NULL THEN
    PERFORM private.enqueue_email_event(
      v_event,
      NEW.booking_id,
      v_cust,
      NEW.id::text,
      v_event || ':' || NEW.booking_id::text || ':' || NEW.id::text
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.trg_enqueue_status_email() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_booking_status_history_email
  AFTER INSERT ON public.booking_status_history
  FOR EACH ROW EXECUTE FUNCTION private.trg_enqueue_status_email();

-- 4. Trigger on tickets to enqueue TICKET_AVAILABLE / TICKET_REPLACED
CREATE OR REPLACE FUNCTION private.trg_enqueue_ticket_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cust UUID;
  v_event TEXT;
BEGIN
  SELECT customer_id INTO v_cust FROM public.bookings WHERE id = NEW.booking_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_event := CASE WHEN TG_OP = 'INSERT' THEN 'TICKET_AVAILABLE' ELSE 'TICKET_REPLACED' END;
  PERFORM private.enqueue_email_event(
    v_event,
    NEW.booking_id,
    v_cust,
    NEW.id::text,
    v_event || ':' || NEW.id::text || ':' || extract(epoch FROM NEW.uploaded_at)::text
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.trg_enqueue_ticket_email() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_tickets_email
  AFTER INSERT OR UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION private.trg_enqueue_ticket_email();

-- 5. Phase 10A: Direct Quotation Payment in private.finalize_payment_submission
CREATE OR REPLACE FUNCTION private.finalize_payment_submission(
  p_customer_id UUID,
  p_booking_id UUID,
  p_quotation_id UUID,
  p_amount NUMERIC,
  p_currency TEXT,
  p_utr_number TEXT,
  p_file_path TEXT,
  p_file_name TEXT,
  p_mime_type TEXT,
  p_file_size INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b public.bookings%ROWTYPE;
  v_q public.quotations%ROWTYPE;
  v_utr TEXT;
  v_payment_id UUID;
BEGIN
  v_utr := UPPER(TRIM(COALESCE(p_utr_number, '')));
  IF length(v_utr) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: UTR number is required' USING ERRCODE = 'P0001';
  END IF;

  -- Lock order: 1. Booking, 2. Quotation
  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.customer_id IS DISTINCT FROM p_customer_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking does not belong to customer' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status NOT IN ('quotation_sent', 'payment_pending', 'payment_rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking not awaiting payment' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id AND booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Quotation not found for booking' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status = 'sent' THEN
    IF v_q.valid_until <= clock_timestamp() THEN
      RAISE EXCEPTION 'QUOTATION_EXPIRED: Quotation has expired' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.quotations
    SET status = 'accepted', accepted_at = clock_timestamp()
    WHERE id = p_quotation_id;
  ELSIF v_q.status <> 'accepted' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Quotation must be sent or accepted' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS DISTINCT FROM v_q.total_amount OR p_currency IS DISTINCT FROM v_q.currency THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Amount or currency mismatch' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE UPPER(TRIM(utr_number)) = v_utr) THEN
    RAISE EXCEPTION 'DUPLICATE_UTR: UTR number already submitted' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, currency, utr_number, status)
  VALUES (p_booking_id, p_quotation_id, p_customer_id, p_amount, p_currency, v_utr, 'submitted')
  RETURNING id INTO v_payment_id;

  INSERT INTO public.payment_receipts (payment_id, file_path, file_name, mime_type, file_size)
  VALUES (v_payment_id, p_file_path, p_file_name, p_mime_type, p_file_size);

  UPDATE public.bookings SET status = 'receipt_submitted' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'receipt_submitted', p_customer_id, 'Payment receipt submitted');
  PERFORM private.log_audit(p_customer_id, 'SUBMIT_PAYMENT', 'payments', v_payment_id, jsonb_build_object('booking_id', p_booking_id));

  IF v_b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(v_b.assigned_admin_id, p_booking_id, 'Payment Receipt Submitted', 'Customer submitted payment receipt for ' || v_b.booking_reference);
  END IF;

  RETURN jsonb_build_object('payment_id', v_payment_id, 'booking_id', p_booking_id, 'status', 'receipt_submitted');
END;
$$;


-- 6. Atomic job claiming for concurrent email workers (service_role only)
CREATE OR REPLACE FUNCTION public.claim_email_outbox_batch(
  p_batch_size INTEGER DEFAULT 10,
  p_stale_minutes INTEGER DEFAULT 5
)
RETURNS SETOF public.email_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    SELECT eo.id
    FROM public.email_outbox eo
    WHERE (
      eo.status = 'pending' AND eo.next_retry_at <= clock_timestamp()
    ) OR (
      eo.status = 'processing' AND eo.next_retry_at <= clock_timestamp() - make_interval(mins => p_stale_minutes)
    )
    ORDER BY eo.next_retry_at ASC, eo.created_at ASC
    LIMIT GREATEST(1, LEAST(p_batch_size, 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.email_outbox eo
  SET status = 'processing',
      attempt_count = eo.attempt_count + 1,
      next_retry_at = clock_timestamp() + make_interval(mins => p_stale_minutes)
  FROM claimed
  WHERE eo.id = claimed.id
  RETURNING eo.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_email_outbox_batch(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_outbox_batch(INTEGER, INTEGER) TO service_role;
