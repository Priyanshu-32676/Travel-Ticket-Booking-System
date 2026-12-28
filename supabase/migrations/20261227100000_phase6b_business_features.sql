-- 20261227100000_phase6b_business_features.sql
-- Phase 6B: Berth preference, primary admin contact, per-admin payment QR,
-- quotation recipient snapshot, actual_ticket_cost, ticket replacement, and revenue reporting.

-- 1. Per-passenger berth preference
ALTER TABLE public.passengers
  ADD COLUMN IF NOT EXISTS berth_preference TEXT;

-- 2. Primary administrator flag on user_roles (at most one primary admin)
ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS is_primary_admin BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_roles_one_primary_admin
  ON public.user_roles (is_primary_admin)
  WHERE is_primary_admin = true;

-- 3. Individual admin payment profiles
CREATE TABLE IF NOT EXISTS public.admin_payment_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_holder_name TEXT NOT NULL,
  upi_id TEXT NOT NULL,
  qr_path TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_payment_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_payment_profiles FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_admin_payment_profiles_updated_at
  BEFORE UPDATE ON public.admin_payment_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Payment recipient snapshot columns on quotations
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS collector_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS collector_account_name TEXT,
  ADD COLUMN IF NOT EXISTS collector_upi_id TEXT,
  ADD COLUMN IF NOT EXISTS collector_qr_path TEXT;

-- 5. Actual ticket purchase cost on tickets (column-level protection from customers)
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS actual_ticket_cost NUMERIC(12,2) CHECK (actual_ticket_cost IS NULL OR actual_ticket_cost >= 0);

REVOKE SELECT ON TABLE public.tickets FROM authenticated;
GRANT SELECT (id, booking_id, ticket_number, file_path, file_name, uploaded_by, uploaded_at)
  ON TABLE public.tickets TO authenticated;

-- 5b. Public policy & payment instruction columns on agency_settings
ALTER TABLE public.agency_settings
  ADD COLUMN IF NOT EXISTS terms_and_conditions TEXT,
  ADD COLUMN IF NOT EXISTS privacy_policy TEXT,
  ADD COLUMN IF NOT EXISTS refund_policy TEXT,
  ADD COLUMN IF NOT EXISTS payment_instructions TEXT;

-- 5c. 6-argument finalize_ticket_upload (retires 5-arg signature without CASCADE)
DROP FUNCTION IF EXISTS public.finalize_ticket_upload(UUID, UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.finalize_ticket_upload(
  p_admin_id UUID,
  p_booking_id UUID,
  p_ticket_number TEXT,
  p_file_path TEXT,
  p_file_name TEXT,
  p_actual_ticket_cost NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_b public.bookings%ROWTYPE;
  v_ticket_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Admin required' USING ERRCODE = 'P0001';
  END IF;
  IF p_actual_ticket_cost IS NULL OR p_actual_ticket_cost < 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Nonnegative actual_ticket_cost required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.status <> 'confirmed' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be confirmed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Verified payment required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.tickets (booking_id, ticket_number, file_path, file_name, uploaded_by, actual_ticket_cost)
  VALUES (p_booking_id, NULLIF(trim(COALESCE(p_ticket_number, '')), ''), p_file_path, p_file_name, p_admin_id, p_actual_ticket_cost)
  RETURNING id INTO v_ticket_id;

  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Ticket Available', 'Your confirmed ticket for ' || v_b.booking_reference || ' is ready to download.');
  PERFORM private.log_audit(p_admin_id, 'UPLOAD_CONFIRMED_TICKET', 'tickets', v_ticket_id, jsonb_build_object('booking_id', p_booking_id));

  RETURN jsonb_build_object('ticket_id', v_ticket_id, 'booking_id', p_booking_id);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_ticket_upload(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ticket_upload(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC) TO service_role;

-- 5d. Server-only ticket replacement
CREATE OR REPLACE FUNCTION public.replace_confirmed_ticket(
  p_admin_id UUID,
  p_ticket_id UUID,
  p_ticket_number TEXT,
  p_file_path TEXT,
  p_file_name TEXT,
  p_actual_ticket_cost NUMERIC,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_t public.tickets%ROWTYPE;
  v_b public.bookings%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Admin required' USING ERRCODE = 'P0001';
  END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL OR p_actual_ticket_cost IS NULL OR p_actual_ticket_cost < 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Reason and nonnegative cost required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_t FROM public.tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Ticket not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_t.booking_id FOR UPDATE;
  IF v_b.status <> 'confirmed' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be confirmed' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.tickets
  SET ticket_number = NULLIF(trim(COALESCE(p_ticket_number, '')), ''),
      file_path = p_file_path,
      file_name = p_file_name,
      uploaded_by = p_admin_id,
      actual_ticket_cost = p_actual_ticket_cost,
      uploaded_at = now()
  WHERE id = p_ticket_id;

  PERFORM private.notify_user(v_b.customer_id, v_b.id, 'Ticket Updated', 'Your ticket for ' || v_b.booking_reference || ' has been updated.');
  PERFORM private.log_audit(p_admin_id, 'REPLACE_CONFIRMED_TICKET', 'tickets', p_ticket_id, jsonb_build_object('old_file_path', v_t.file_path, 'reason', trim(p_reason)));

  RETURN jsonb_build_object('ticket_id', p_ticket_id, 'booking_id', v_b.id);
END;
$$;

REVOKE ALL ON FUNCTION public.replace_confirmed_ticket(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_confirmed_ticket(UUID, UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT) TO service_role;

-- 6. Public primary admin contact & public agency info (anon + authenticated)
CREATE OR REPLACE FUNCTION public.get_primary_admin_contact()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'full_name', p.full_name,
        'phone', a.phone,
        'email', a.email
      )
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id
      CROSS JOIN LATERAL (SELECT phone, email FROM public.agency_settings LIMIT 1) a
      WHERE ur.role = 'admin' AND ur.is_primary_admin = true
      LIMIT 1
    ),
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.get_public_agency_info()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_build_object(
        'agency_name', agency_name,
        'phone', phone,
        'email', email,
        'address', address,
        'logo_path', logo_path,
        'tatkal_customer_cutoff_label', tatkal_customer_cutoff_label,
        'tatkal_max_passengers', tatkal_max_passengers,
        'terms_and_conditions', terms_and_conditions,
        'privacy_policy', privacy_policy,
        'refund_policy', refund_policy,
        'payment_instructions', payment_instructions
      )
      FROM public.agency_settings
      LIMIT 1
    ),
    '{}'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.get_primary_admin_contact(), public.get_public_agency_info() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_primary_admin_contact(), public.get_public_agency_info() TO anon, authenticated;

-- 7. Update create_booking to store per-passenger berth_preference (same 11-arg signature)
CREATE OR REPLACE FUNCTION public.create_booking(
  p_travel_type TEXT,
  p_source TEXT,
  p_destination TEXT,
  p_journey_date DATE,
  p_return_date DATE DEFAULT NULL,
  p_special_requirements TEXT DEFAULT NULL,
  p_passengers JSONB DEFAULT '[]'::jsonb,
  p_booking_type TEXT DEFAULT NULL,
  p_train_number_or_name TEXT DEFAULT NULL,
  p_train_class TEXT DEFAULT NULL,
  p_boarding_station TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_count INTEGER;
  v_booking_id UUID;
  v_booking_ref TEXT;
  v_p JSONB;
  v_age INTEGER;
  v_gender TEXT;
  v_ptype TEXT;
  v_pname TEXT;
  v_berth TEXT;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  IF p_travel_type NOT IN ('Flight', 'Train', 'Bus') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: New bookings only support Flight, Train, or Bus' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(trim(COALESCE(p_source, '')), '') IS NULL OR NULLIF(trim(COALESCE(p_destination, '')), '') IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Source and destination are required' USING ERRCODE = 'P0001';
  END IF;

  IF p_journey_date IS NULL OR p_journey_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid journey_date' USING ERRCODE = 'P0001';
  END IF;

  IF p_return_date IS NOT NULL AND p_return_date < p_journey_date THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: return_date must be >= journey_date' USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_passengers) <> 'array' OR jsonb_array_length(p_passengers) < 1 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: At least one passenger is required' USING ERRCODE = 'P0001';
  END IF;

  v_count := jsonb_array_length(p_passengers);

  INSERT INTO public.bookings (
    customer_id, travel_type, source, destination, journey_date, return_date,
    passenger_count, special_requirements, status,
    booking_type, train_number_or_name, train_class, boarding_station
  )
  VALUES (
    v_user_id, p_travel_type, trim(p_source), trim(p_destination), p_journey_date, p_return_date,
    v_count, NULLIF(trim(COALESCE(p_special_requirements, '')), ''), 'request_submitted',
    CASE WHEN p_travel_type = 'Train' THEN COALESCE(p_booking_type, 'normal') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_train_number_or_name, '')), '') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_train_class, '')), '') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_boarding_station, '')), '') ELSE NULL END
  )
  RETURNING id, booking_reference INTO v_booking_id, v_booking_ref;

  FOR v_p IN SELECT * FROM jsonb_array_elements(p_passengers)
  LOOP
    v_pname := NULLIF(trim(COALESCE(v_p ->> 'full_name', '')), '');
    v_age := (v_p ->> 'age')::integer;
    v_gender := v_p ->> 'gender';
    v_ptype := v_p ->> 'passenger_type';
    v_berth := NULLIF(trim(COALESCE(v_p ->> 'berth_preference', '')), '');

    IF v_pname IS NULL OR v_age IS NULL OR v_age < 0 OR v_age > 120
       OR v_gender NOT IN ('male', 'female', 'other')
       OR v_ptype NOT IN ('adult', 'child', 'infant') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid passenger record' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.passengers (booking_id, full_name, age, gender, passenger_type, berth_preference)
    VALUES (v_booking_id, v_pname, v_age, v_gender, v_ptype, CASE WHEN p_travel_type = 'Train' THEN v_berth ELSE NULL END);
  END LOOP;

  PERFORM private.log_booking_status(v_booking_id, NULL, 'request_submitted', v_user_id, 'Booking request submitted');
  PERFORM private.log_audit(v_user_id, 'CREATE_BOOKING', 'bookings', v_booking_id, jsonb_build_object('booking_reference', v_booking_ref));

  RETURN jsonb_build_object('booking_id', v_booking_id, 'booking_reference', v_booking_ref, 'status', 'request_submitted');
END;
$$;

-- 8. Admin payment details RPCs
CREATE OR REPLACE FUNCTION public.get_my_payment_details()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_rec public.admin_payment_profiles%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_rec FROM public.admin_payment_profiles WHERE admin_id = v_admin_id;
  IF NOT FOUND THEN
    RETURN '{}'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'id', v_rec.id,
    'account_holder_name', v_rec.account_holder_name,
    'upi_id', v_rec.upi_id,
    'qr_path', v_rec.qr_path,
    'updated_at', v_rec.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_payment_details(p_account_holder_name TEXT, p_upi_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(trim(COALESCE(p_account_holder_name, '')), '') IS NULL
     OR NULLIF(trim(COALESCE(p_upi_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Account holder name and UPI ID required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.admin_payment_profiles (admin_id, account_holder_name, upi_id)
  VALUES (v_admin_id, trim(p_account_holder_name), trim(p_upi_id))
  ON CONFLICT (admin_id) DO UPDATE
    SET account_holder_name = EXCLUDED.account_holder_name,
        upi_id = EXCLUDED.upi_id
  RETURNING id INTO v_id;

  PERFORM private.log_audit(v_admin_id, 'UPDATE_MY_PAYMENT_DETAILS', 'admin_payment_profiles', v_id, '{}'::jsonb);
  RETURN jsonb_build_object('id', v_id, 'upi_id', trim(p_upi_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_admin_payment_qr(p_admin_id UUID, p_qr_path TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_admin_id AND role = 'admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Admin required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.admin_payment_profiles
  SET qr_path = p_qr_path
  WHERE admin_id = p_admin_id
  RETURNING id INTO v_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIGURATION_REQUIRED: Configure UPI details before uploading QR' USING ERRCODE = 'P0001';
  END IF;

  PERFORM private.log_audit(p_admin_id, 'UPLOAD_ADMIN_PAYMENT_QR', 'admin_payment_profiles', v_id, '{}'::jsonb);
  RETURN jsonb_build_object('id', v_id, 'qr_path', p_qr_path);
END;
$$;

-- 9. Update send_quotation to snapshot collector payment details
CREATE OR REPLACE FUNCTION public.send_quotation(p_quotation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_q public.quotations%ROWTYPE;
  v_b public.bookings%ROWTYPE;
  v_pay public.admin_payment_profiles%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_q.booking_id FOR UPDATE;
  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status <> 'draft' OR v_b.status <> 'under_review' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Quotation must be draft and booking under_review' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED: Cannot send an expired quotation' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_pay FROM public.admin_payment_profiles WHERE admin_id = v_admin_id;
  IF NOT FOUND OR v_pay.qr_path IS NULL THEN
    RAISE EXCEPTION 'CONFIGURATION_REQUIRED: Admin UPI ID and QR must be configured before sending quotation' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.quotations
  SET status = 'sent',
      collector_admin_id = v_admin_id,
      collector_account_name = v_pay.account_holder_name,
      collector_upi_id = v_pay.upi_id,
      collector_qr_path = v_pay.qr_path
  WHERE id = p_quotation_id;

  UPDATE public.bookings SET status = 'quotation_sent' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'quotation_sent', v_admin_id, 'Quotation sent');
  PERFORM private.notify_user(v_b.customer_id, v_b.id, 'Quotation Received', 'A quotation for ' || v_b.booking_reference || ' is ready for your review.');
  PERFORM private.log_audit(v_admin_id, 'SEND_QUOTATION', 'quotations', p_quotation_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('quotation_id', p_quotation_id, 'booking_id', v_b.id, 'status', 'quotation_sent');
END;
$$;

-- 10. Admin revenue & profit reporting RPCs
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
          p.amount AS total_paid,
          p.currency,
          tk.ticket_number,
          tk.actual_ticket_cost,
          CASE WHEN tk.actual_ticket_cost IS NOT NULL THEN p.amount - tk.actual_ticket_cost ELSE NULL END AS agency_earning,
          b.assigned_admin_id AS collector_admin_id,
          prof.full_name AS collector_admin_name
        FROM public.bookings b
        JOIN public.payments p ON p.booking_id = b.id AND p.status = 'verified'
        LEFT JOIN LATERAL (
          SELECT ticket_number, actual_ticket_cost
          FROM public.tickets
          WHERE booking_id = b.id
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) tk ON true
        LEFT JOIN public.profiles prof ON prof.id = b.assigned_admin_id
        WHERE (p_start_date IS NULL OR b.journey_date >= p_start_date)
          AND (p_end_date IS NULL OR b.journey_date <= p_end_date)
          AND (p_admin_id IS NULL OR b.assigned_admin_id = p_admin_id)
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

-- Grants
REVOKE ALL ON FUNCTION
  public.get_my_payment_details(),
  public.update_my_payment_details(TEXT, TEXT),
  public.get_admin_revenue_report(DATE, DATE, UUID, TEXT, INTEGER, INTEGER)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_my_payment_details(),
  public.update_my_payment_details(TEXT, TEXT),
  public.get_admin_revenue_report(DATE, DATE, UUID, TEXT, INTEGER, INTEGER)
TO authenticated;

REVOKE ALL ON FUNCTION public.finalize_admin_payment_qr(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_admin_payment_qr(UUID, TEXT) TO service_role;
