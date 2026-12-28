-- 20261230090000_refunds.sql
-- Phase 9: Refund Management (GitHub Issue #26)

-- 1. Extend bookings.status CHECK constraint to include refund_processing and refunded
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check CHECK (
  status IN (
    'request_submitted',
    'under_review',
    'quotation_sent',
    'quotation_rejected',
    'payment_pending',
    'receipt_submitted',
    'payment_verification',
    'payment_rejected',
    'payment_verified',
    'booking_in_progress',
    'confirmed',
    'cancelled',
    'refund_processing',
    'refunded'
  )
);

-- 2. Private storage bucket for refund proofs (5 MB = 5242880 bytes)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'refund-proofs', 'refund-proofs', false, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 3. public.refunds table
CREATE TABLE public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE,
  payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL,
  initiated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0 AND char_length(reason) <= 500),
  amount_due NUMERIC(12,2) NOT NULL CHECK (amount_due > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  refund_upi_id TEXT NULL,
  refund_amount NUMERIC(12,2) NULL CHECK (refund_amount IS NULL OR refund_amount > 0),
  refund_utr TEXT NULL,
  refund_date DATE NULL,
  proof_path TEXT NULL UNIQUE,
  locked_at TIMESTAMPTZ NULL,
  completed_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  target_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  CONSTRAINT fk_refunds_booking_customer
    FOREIGN KEY (booking_id, customer_id) REFERENCES public.bookings(id, customer_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX idx_refunds_utr_normalized
  ON public.refunds (UPPER(TRIM(refund_utr)))
  WHERE refund_utr IS NOT NULL;

ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.refunds TO authenticated;

CREATE POLICY refunds_select_own_customer ON public.refunds
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() AND private.is_customer());

CREATE POLICY refunds_select_admin ON public.refunds
  FOR SELECT TO authenticated
  USING (private.is_admin());

-- 4. initiate_refund
CREATE OR REPLACE FUNCTION public.initiate_refund(p_booking_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
  v_p public.payments%ROWTYPE;
  v_refund public.refunds%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL OR char_length(trim(p_reason)) > 500 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Reason required (max 500 chars)' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Assigned admin required' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.status NOT IN ('payment_verified', 'booking_in_progress') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be payment_verified or booking_in_progress' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tickets WHERE booking_id = p_booking_id) THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot refund booking with uploaded tickets' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_p FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Verified payment required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.refunds (booking_id, payment_id, customer_id, initiated_by, reason, amount_due, currency)
  VALUES (p_booking_id, v_p.id, v_b.customer_id, v_admin_id, trim(p_reason), v_p.amount, v_p.currency)
  RETURNING * INTO v_refund;

  UPDATE public.bookings SET status = 'refund_processing' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'refund_processing', v_admin_id, trim(p_reason));
  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Refund Initiated', 'A full refund for ' || v_b.booking_reference || ' has been initiated.');
  PERFORM private.log_audit(v_admin_id, 'INITIATE_REFUND', 'refunds', v_refund.id, jsonb_build_object('booking_id', p_booking_id));

  RETURN to_jsonb(v_refund);
END;
$$;

-- 5. submit_refund_upi
CREATE OR REPLACE FUNCTION public.submit_refund_upi(p_booking_id UUID, p_upi_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
  v_r public.refunds%ROWTYPE;
  v_upi TEXT;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.customer_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not owned by caller' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.refunds WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.status <> 'refund_processing' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking not in refund_processing' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Refund destination is locked' USING ERRCODE = 'P0001';
  END IF;

  v_upi := NULLIF(trim(COALESCE(p_upi_id, '')), '');
  IF v_upi IS NOT NULL AND v_upi !~ '^[a-zA-Z0-9.\-_]{2,255}@[a-zA-Z]{2,64}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid UPI ID format' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.refunds SET refund_upi_id = v_upi WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(v_b.assigned_admin_id, p_booking_id, 'Refund Destination Updated', 'Customer updated refund destination for ' || v_b.booking_reference);
  END IF;

  RETURN to_jsonb(v_r);
END;
$$;

-- 6. lock_refund_destination
CREATE OR REPLACE FUNCTION public.lock_refund_destination(p_booking_id UUID, p_expected_upi TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
  v_r public.refunds%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Assigned admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.refunds WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.status <> 'refund_processing' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking not in refund_processing' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Destination already locked' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(v_r.refund_upi_id, '') IS DISTINCT FROM COALESCE(NULLIF(trim(COALESCE(p_expected_upi, '')), ''), '') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Expected UPI does not match current destination' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.refunds SET locked_at = clock_timestamp() WHERE id = v_r.id RETURNING * INTO v_r;
  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Refund Destination Locked', 'Refund destination locked for ' || v_b.booking_reference);
  PERFORM private.log_audit(v_admin_id, 'LOCK_REFUND_DESTINATION', 'refunds', v_r.id, '{}'::jsonb);

  RETURN to_jsonb(v_r);
END;
$$;

-- 7. complete_refund
CREATE OR REPLACE FUNCTION public.complete_refund(
  p_booking_id UUID,
  p_amount NUMERIC,
  p_utr TEXT,
  p_refund_date DATE,
  p_attach_proof BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
  v_p public.payments%ROWTYPE;
  v_r public.refunds%ROWTYPE;
  v_utr TEXT := UPPER(TRIM(COALESCE(p_utr, '')));
  v_ist_today DATE := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;
  IF v_utr !~ '^[A-Z0-9_-]{6,64}$' OR p_refund_date IS NULL OR p_refund_date > v_ist_today THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Valid UTR (6-64 alphanumeric chars) and non-future IST refund_date required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Assigned admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.refunds WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.status <> 'refund_processing' OR v_r.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Refund not in processing state' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.locked_at IS NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Refund destination must be locked first' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(p_attach_proof, false) AND v_r.proof_path IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Refund proof must be uploaded first when p_attach_proof is true' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount IS DISTINCT FROM v_r.amount_due THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Refund amount must equal full verified payment' USING ERRCODE = 'P0001';
  END IF;

  IF p_refund_date < (v_r.locked_at AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Refund date cannot precede destination lock date' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_p FROM public.payments WHERE id = v_r.payment_id;
  IF p_refund_date < (v_p.created_at AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Refund date cannot precede payment date' USING ERRCODE = 'P0001';
  END IF;
  IF UPPER(TRIM(v_p.utr_number)) = v_utr THEN
    RAISE EXCEPTION 'DUPLICATE_UTR: Refund UTR cannot match original payment UTR' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.refunds
  SET refund_amount = p_amount,
      refund_utr = v_utr,
      refund_date = p_refund_date,
      completed_by = v_admin_id,
      completed_at = clock_timestamp()
  WHERE id = v_r.id
  RETURNING * INTO v_r;

  UPDATE public.bookings SET status = 'refunded' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'refunded', v_admin_id, 'Full refund completed');
  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Refund Completed', 'Your full refund for ' || v_b.booking_reference || ' has been completed.');
  PERFORM private.log_audit(v_admin_id, 'COMPLETE_REFUND', 'refunds', v_r.id, jsonb_build_object('booking_id', p_booking_id));

  RETURN to_jsonb(v_r);
END;
$$;

-- 8. Update get_admin_revenue_report for net revenue after refunds
CREATE OR REPLACE FUNCTION public.get_admin_revenue_report(
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_admin_id UUID DEFAULT NULL,
  p_travel_type TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(row_to_json(t))
      FROM (
        SELECT
          b.booking_reference,
          b.travel_type,
          b.passenger_count,
          b.journey_date,
          b.status AS booking_status,
          p.amount AS gross_paid,
          COALESCE(rf.refund_amount, 0.00) AS refunded_amount,
          (p.amount - COALESCE(rf.refund_amount, 0.00)) AS total_paid,
          p.currency,
          tk.latest_ticket_number AS ticket_number,
          tk.ticket_count,
          tk.total_ticket_cost AS actual_ticket_cost,
          CASE
            WHEN b.status = 'refund_processing' THEN NULL
            WHEN b.status = 'refunded' THEN (p.amount - COALESCE(rf.refund_amount, 0.00)) - COALESCE(tk.total_ticket_cost, 0.00)
            WHEN tk.total_ticket_cost IS NOT NULL THEN p.amount - tk.total_ticket_cost
            ELSE NULL
          END AS agency_earning,
          q.collector_admin_id AS collector_admin_id,
          q.collector_account_name AS collector_admin_name
        FROM public.bookings b
        JOIN public.payments p ON p.booking_id = b.id AND p.status = 'verified'
        LEFT JOIN public.quotations q ON q.id = p.quotation_id
        LEFT JOIN public.refunds rf ON rf.booking_id = b.id AND rf.completed_at IS NOT NULL
        LEFT JOIN LATERAL (
          SELECT
            MAX(ticket_number) AS latest_ticket_number,
            COUNT(*)::integer AS ticket_count,
            CASE
              WHEN COUNT(*) > 0 AND COUNT(*) = COUNT(actual_ticket_cost)
              THEN SUM(actual_ticket_cost)
              ELSE NULL
            END AS total_ticket_cost
          FROM public.tickets
          WHERE booking_id = b.id
        ) tk ON true
        WHERE (p_start_date IS NULL OR b.journey_date >= p_start_date)
          AND (p_end_date IS NULL OR b.journey_date <= p_end_date)
          AND (p_admin_id IS NULL OR q.collector_admin_id = p_admin_id)
          AND (p_travel_type IS NULL OR b.travel_type = p_travel_type)
        ORDER BY b.created_at DESC
        LIMIT GREATEST(1, LEAST(p_limit, 200))
        OFFSET GREATEST(0, p_offset)
      ) t
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.initiate_refund(UUID, TEXT),
  public.submit_refund_upi(UUID, TEXT),
  public.lock_refund_destination(UUID, TEXT),
  public.complete_refund(UUID, NUMERIC, TEXT, DATE, BOOLEAN)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.initiate_refund(UUID, TEXT),
  public.submit_refund_upi(UUID, TEXT),
  public.lock_refund_destination(UUID, TEXT),
  public.complete_refund(UUID, NUMERIC, TEXT, DATE, BOOLEAN)
TO authenticated;

-- 9. Server-only refund proof finalization
CREATE OR REPLACE FUNCTION public.finalize_refund_proof(p_admin_id UUID, p_refund_id UUID, p_file_path TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_r public.refunds%ROWTYPE;
  v_b public.bookings%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    WHERE u.id = p_admin_id AND u.email_confirmed_at IS NOT NULL AND ur.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  IF p_file_path IS NULL OR p_file_path !~ ('^' || p_refund_id::text || '/[0-9a-f-]{36}\.(jpeg|png|webp)$') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid proof storage path' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.refunds WHERE id = p_refund_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Refund not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_r.booking_id FOR UPDATE;
  SELECT * INTO v_r FROM public.refunds WHERE id = p_refund_id FOR UPDATE;

  IF v_b.assigned_admin_id IS DISTINCT FROM p_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Assigned admin required' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.status <> 'refund_processing' OR v_r.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Refund not in processing state' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.locked_at IS NULL THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Refund destination must be locked first' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.proof_path IS NOT NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Refund proof already attached' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'refund-proofs' AND name = p_file_path) THEN
    RAISE EXCEPTION 'NOT_FOUND: Refund proof object missing in storage' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.refunds SET proof_path = p_file_path WHERE id = p_refund_id;
  PERFORM private.log_audit(p_admin_id, 'UPLOAD_REFUND_PROOF', 'refunds', p_refund_id, '{}'::jsonb);
  RETURN jsonb_build_object('refund_id', p_refund_id, 'proof_path', p_file_path);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_refund_proof(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_refund_proof(UUID, UUID, TEXT) TO service_role;
