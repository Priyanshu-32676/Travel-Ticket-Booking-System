-- 20261227080000_payment_storage_and_rpcs.sql
-- Phase 5: Private payment-receipts bucket, active payment index, and payment RPCs

-- 1. Private storage bucket for payment receipts (10 MB = 10485760 bytes)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-receipts',
  'payment-receipts',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Prevent simultaneous active payment attempts per booking
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_active_per_booking
  ON public.payments (booking_id)
  WHERE status IN ('submitted', 'under_verification');

-- 3. Server-only payment finalization (invoked by submit_payment Edge Function via service_role)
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

  IF v_b.status NOT IN ('payment_pending', 'payment_rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking not awaiting payment' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id AND booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_q.status <> 'accepted' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Accepted quotation required' USING ERRCODE = 'P0001';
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

REVOKE ALL ON FUNCTION private.finalize_payment_submission(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.finalize_payment_submission(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

-- PostgREST-accessible wrapper restricted exclusively to service_role
CREATE OR REPLACE FUNCTION public.finalize_payment_submission(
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
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.finalize_payment_submission(
    p_customer_id, p_booking_id, p_quotation_id, p_amount, p_currency,
    p_utr_number, p_file_path, p_file_name, p_mime_type, p_file_size
  );
$$;

REVOKE ALL ON FUNCTION public.finalize_payment_submission(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_payment_submission(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

-- 4. start_payment_verification
CREATE OR REPLACE FUNCTION public.start_payment_verification(p_payment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_p public.payments%ROWTYPE;
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_p.booking_id FOR UPDATE;
  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id FOR UPDATE;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'receipt_submitted' OR v_p.status <> 'submitted' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Payment not in submitted state' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payment_receipts WHERE payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Linked receipt required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payments SET status = 'under_verification' WHERE id = p_payment_id;
  UPDATE public.bookings SET status = 'payment_verification' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'payment_verification', v_admin_id, 'Started payment verification');
  PERFORM private.log_audit(v_admin_id, 'START_PAYMENT_VERIFICATION', 'payments', p_payment_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('payment_id', p_payment_id, 'booking_id', v_b.id, 'status', 'payment_verification');
END;
$$;

-- 5. verify_payment
CREATE OR REPLACE FUNCTION public.verify_payment(p_payment_id UUID, p_bank_verified BOOLEAN DEFAULT false)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_p public.payments%ROWTYPE;
  v_b public.bookings%ROWTYPE;
  v_verified_at TIMESTAMPTZ := now();
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  IF p_bank_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Explicit bank/UPI verification acknowledgement required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_p.booking_id FOR UPDATE;
  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id FOR UPDATE;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_p.customer_id = v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Self-verification prohibited' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'payment_verification' OR v_p.status <> 'under_verification' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Payment not under verification' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payment_receipts WHERE payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Linked receipt required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payments
  SET status = 'verified', verified_by = v_admin_id, verified_at = v_verified_at
  WHERE id = p_payment_id;

  UPDATE public.bookings SET status = 'payment_verified' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'payment_verified', v_admin_id, 'Payment verified');
  PERFORM private.notify_user(v_b.customer_id, v_b.id, 'Payment Verified', 'Your payment for ' || v_b.booking_reference || ' has been verified.');
  PERFORM private.log_audit(v_admin_id, 'VERIFY_PAYMENT', 'payments', p_payment_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('payment_id', p_payment_id, 'booking_id', v_b.id, 'status', 'payment_verified', 'verified_at', v_verified_at);
END;
$$;

-- 6. reject_payment
CREATE OR REPLACE FUNCTION public.reject_payment(p_payment_id UUID, p_rejection_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_p public.payments%ROWTYPE;
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(trim(COALESCE(p_rejection_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Rejection reason is required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Payment not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_p.booking_id FOR UPDATE;
  SELECT * INTO v_p FROM public.payments WHERE id = p_payment_id FOR UPDATE;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'payment_verification' OR v_p.status <> 'under_verification' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Payment not under verification' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payment_receipts WHERE payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Linked receipt required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payments
  SET status = 'rejected', rejection_reason = trim(p_rejection_reason)
  WHERE id = p_payment_id;

  UPDATE public.bookings SET status = 'payment_rejected' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'payment_rejected', v_admin_id, trim(p_rejection_reason));
  PERFORM private.notify_user(v_b.customer_id, v_b.id, 'Payment Rejected', 'Your payment for ' || v_b.booking_reference || ' was rejected. Please resubmit.');
  PERFORM private.log_audit(v_admin_id, 'REJECT_PAYMENT', 'payments', p_payment_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('payment_id', p_payment_id, 'booking_id', v_b.id, 'status', 'payment_rejected');
END;
$$;

REVOKE ALL ON FUNCTION
  public.start_payment_verification(UUID),
  public.verify_payment(UUID, BOOLEAN),
  public.reject_payment(UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.start_payment_verification(UUID),
  public.verify_payment(UUID, BOOLEAN),
  public.reject_payment(UUID, TEXT)
TO authenticated;
