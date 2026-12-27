-- 20261227070000_booking_and_quotation_rpcs.sql
-- Phase 4: Booking and Quotation Management RPCs

-- Internal helpers
CREATE OR REPLACE FUNCTION private.log_booking_status(
  p_booking_id UUID,
  p_old_status TEXT,
  p_new_status TEXT,
  p_changed_by UUID,
  p_remarks TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by, remarks)
  VALUES (p_booking_id, p_old_status, p_new_status, p_changed_by, p_remarks);
END;
$$;

CREATE OR REPLACE FUNCTION private.log_audit(
  p_actor_id UUID,
  p_action TEXT,
  p_table_name TEXT,
  p_record_id UUID,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, details)
  VALUES (p_actor_id, p_action, p_table_name, p_record_id, COALESCE(p_details, '{}'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_user(
  p_user_id UUID,
  p_booking_id UUID,
  p_title TEXT,
  p_message TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, booking_id, title, message)
  VALUES (p_user_id, p_booking_id, p_title, p_message);
END;
$$;

REVOKE ALL ON FUNCTION private.log_booking_status(UUID, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.log_audit(UUID, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.notify_user(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- 1. create_booking
CREATE OR REPLACE FUNCTION public.create_booking(
  p_travel_type TEXT,
  p_source TEXT,
  p_destination TEXT,
  p_journey_date DATE,
  p_return_date DATE DEFAULT NULL,
  p_special_requirements TEXT DEFAULT NULL,
  p_passengers JSONB DEFAULT '[]'::jsonb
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
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  IF p_travel_type NOT IN ('Flight', 'Train', 'Bus', 'Hotel', 'Other') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid travel_type' USING ERRCODE = 'P0001';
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
    passenger_count, special_requirements, status
  )
  VALUES (
    v_user_id, p_travel_type, trim(p_source), trim(p_destination), p_journey_date, p_return_date,
    v_count, NULLIF(trim(COALESCE(p_special_requirements, '')), ''), 'request_submitted'
  )
  RETURNING id, booking_reference INTO v_booking_id, v_booking_ref;

  FOR v_p IN SELECT * FROM jsonb_array_elements(p_passengers)
  LOOP
    v_pname := NULLIF(trim(COALESCE(v_p ->> 'full_name', '')), '');
    v_age := (v_p ->> 'age')::integer;
    v_gender := v_p ->> 'gender';
    v_ptype := v_p ->> 'passenger_type';

    IF v_pname IS NULL OR v_age IS NULL OR v_age < 0 OR v_age > 120
       OR v_gender NOT IN ('male', 'female', 'other')
       OR v_ptype NOT IN ('adult', 'child', 'infant') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid passenger record' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.passengers (booking_id, full_name, age, gender, passenger_type)
    VALUES (v_booking_id, v_pname, v_age, v_gender, v_ptype);
  END LOOP;

  PERFORM private.log_booking_status(v_booking_id, NULL, 'request_submitted', v_user_id, 'Booking request submitted');
  PERFORM private.log_audit(v_user_id, 'CREATE_BOOKING', 'bookings', v_booking_id, jsonb_build_object('booking_reference', v_booking_ref));

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_reference', v_booking_ref,
    'status', 'request_submitted'
  );
END;
$$;

-- 2. start_booking_review
CREATE OR REPLACE FUNCTION public.start_booking_review(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status = 'request_submitted' AND v_booking.assigned_admin_id IS NULL THEN
    UPDATE public.bookings
    SET status = 'under_review', assigned_admin_id = v_admin_id
    WHERE id = p_booking_id;
  ELSIF v_booking.status = 'quotation_rejected' AND v_booking.assigned_admin_id = v_admin_id THEN
    UPDATE public.bookings
    SET status = 'under_review'
    WHERE id = p_booking_id;
  ELSE
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot start review from current state' USING ERRCODE = 'P0001';
  END IF;

  PERFORM private.log_booking_status(p_booking_id, v_booking.status, 'under_review', v_admin_id, 'Admin started review');
  PERFORM private.log_audit(v_admin_id, 'START_BOOKING_REVIEW', 'bookings', p_booking_id, jsonb_build_object('old_status', v_booking.status));

  RETURN jsonb_build_object('booking_id', p_booking_id, 'assigned_admin_id', v_admin_id, 'status', 'under_review');
END;
$$;

-- 3. create_quotation
CREATE OR REPLACE FUNCTION public.create_quotation(
  p_booking_id UUID,
  p_amount NUMERIC,
  p_service_charge NUMERIC DEFAULT 0.00,
  p_notes TEXT DEFAULT NULL,
  p_valid_until TIMESTAMPTZ DEFAULT (now() + interval '48 hours')
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_currency TEXT;
  v_q_id UUID;
  v_total NUMERIC(12,2);
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT currency INTO v_currency FROM public.agency_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIGURATION_REQUIRED: agency_settings not configured' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'under_review' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be under_review' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_service_charge IS NULL OR p_service_charge < 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid quotation amounts' USING ERRCODE = 'P0001';
  END IF;

  IF p_valid_until IS NULL OR p_valid_until <= now() THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: valid_until must be in the future' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (SELECT 1 FROM public.quotations WHERE booking_id = p_booking_id AND status IN ('draft', 'sent', 'accepted')) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Active quotation already exists' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.quotations (booking_id, amount, service_charge, currency, notes, status, valid_until, created_by)
  VALUES (p_booking_id, p_amount, p_service_charge, v_currency, p_notes, 'draft', p_valid_until, v_admin_id)
  RETURNING id, total_amount INTO v_q_id, v_total;

  PERFORM private.log_audit(v_admin_id, 'CREATE_QUOTATION', 'quotations', v_q_id, jsonb_build_object('booking_id', p_booking_id, 'total_amount', v_total));

  RETURN jsonb_build_object('quotation_id', v_q_id, 'total_amount', v_total, 'status', 'draft');
END;
$$;

-- 4. update_quotation
CREATE OR REPLACE FUNCTION public.update_quotation(
  p_quotation_id UUID,
  p_amount NUMERIC,
  p_service_charge NUMERIC DEFAULT 0.00,
  p_notes TEXT DEFAULT NULL,
  p_valid_until TIMESTAMPTZ DEFAULT (now() + interval '48 hours')
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_q public.quotations%ROWTYPE;
  v_b public.bookings%ROWTYPE;
  v_total NUMERIC(12,2);
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_q.booking_id FOR UPDATE;
  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status <> 'draft' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Only draft quotations can be updated' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_service_charge IS NULL OR p_service_charge < 0 OR p_valid_until <= now() THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid quotation parameters' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.quotations
  SET amount = p_amount, service_charge = p_service_charge, notes = p_notes, valid_until = p_valid_until
  WHERE id = p_quotation_id
  RETURNING total_amount INTO v_total;

  PERFORM private.log_audit(v_admin_id, 'UPDATE_QUOTATION', 'quotations', p_quotation_id, jsonb_build_object('total_amount', v_total));

  RETURN jsonb_build_object('quotation_id', p_quotation_id, 'total_amount', v_total, 'status', 'draft');
END;
$$;

-- 5. send_quotation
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

  UPDATE public.quotations SET status = 'sent' WHERE id = p_quotation_id;
  UPDATE public.bookings SET status = 'quotation_sent' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'quotation_sent', v_admin_id, 'Quotation sent');
  PERFORM private.notify_user(v_b.customer_id, v_b.id, 'Quotation Received', 'A quotation for ' || v_b.booking_reference || ' is ready for your review.');
  PERFORM private.log_audit(v_admin_id, 'SEND_QUOTATION', 'quotations', p_quotation_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('quotation_id', p_quotation_id, 'booking_id', v_b.id, 'status', 'quotation_sent');
END;
$$;

-- 6. accept_quotation
CREATE OR REPLACE FUNCTION public.accept_quotation(p_quotation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_q public.quotations%ROWTYPE;
  v_b public.bookings%ROWTYPE;
  v_accepted_at TIMESTAMPTZ := now();
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_q.booking_id FOR UPDATE;
  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;

  IF v_b.customer_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking does not belong to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status <> 'sent' OR v_b.status <> 'quotation_sent' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Quotation is not in sent state' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED: Quotation has expired' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED: Quotation has expired' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.quotations SET status = 'accepted', accepted_at = v_accepted_at WHERE id = p_quotation_id;
  UPDATE public.bookings SET status = 'payment_pending' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'payment_pending', v_user_id, 'Quotation accepted');
  IF v_b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(v_b.assigned_admin_id, v_b.id, 'Quotation Accepted', 'Customer accepted quotation for ' || v_b.booking_reference);
  END IF;
  PERFORM private.log_audit(v_user_id, 'ACCEPT_QUOTATION', 'quotations', p_quotation_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('booking_id', v_b.id, 'quotation_id', p_quotation_id, 'status', 'payment_pending', 'accepted_at', v_accepted_at);
END;
$$;

-- 7. reject_quotation
CREATE OR REPLACE FUNCTION public.reject_quotation(p_quotation_id UUID, p_remarks TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_q public.quotations%ROWTYPE;
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = v_q.booking_id FOR UPDATE;
  SELECT * INTO v_q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;

  IF v_b.customer_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking does not belong to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.status <> 'sent' OR v_b.status <> 'quotation_sent' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Quotation is not in sent state' USING ERRCODE = 'P0001';
  END IF;

  IF v_q.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED: Quotation has expired' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.quotations SET status = 'rejected' WHERE id = p_quotation_id;
  UPDATE public.bookings SET status = 'quotation_rejected' WHERE id = v_b.id;

  PERFORM private.log_booking_status(v_b.id, v_b.status, 'quotation_rejected', v_user_id, COALESCE(p_remarks, 'Quotation rejected'));
  IF v_b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(v_b.assigned_admin_id, v_b.id, 'Quotation Rejected', 'Customer rejected quotation for ' || v_b.booking_reference);
  END IF;
  PERFORM private.log_audit(v_user_id, 'REJECT_QUOTATION', 'quotations', p_quotation_id, jsonb_build_object('booking_id', v_b.id));

  RETURN jsonb_build_object('booking_id', v_b.id, 'quotation_id', p_quotation_id, 'status', 'quotation_rejected');
END;
$$;

-- 8. expire_quotations (scoped to caller's assigned bookings)
CREATE OR REPLACE FUNCTION public.expire_quotations()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_expired_count INTEGER := 0;
  v_rec RECORD;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  FOR v_rec IN
    SELECT q.id AS q_id, q.booking_id AS b_id
    FROM public.quotations q
    JOIN public.bookings b ON b.id = q.booking_id
    WHERE b.assigned_admin_id = v_admin_id
      AND q.status = 'sent'
      AND q.valid_until <= clock_timestamp()
      AND b.status = 'quotation_sent'
    FOR UPDATE OF b, q
  LOOP
    UPDATE public.quotations SET status = 'expired' WHERE id = v_rec.q_id;
    UPDATE public.bookings SET status = 'under_review' WHERE id = v_rec.b_id;
    PERFORM private.log_booking_status(v_rec.b_id, 'quotation_sent', 'under_review', v_admin_id, 'Quotation expired');
    v_expired_count := v_expired_count + 1;
  END LOOP;

  RETURN jsonb_build_object('expired_count', v_expired_count);
END;
$$;

-- 9. cancel_booking
CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id UUID, p_remarks TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_authenticated_verified() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified user required' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(trim(COALESCE(p_remarks, '')), '') IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Cancellation remarks required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF NOT (
    (v_b.customer_id = v_user_id AND private.is_customer())
    OR (v_b.assigned_admin_id = v_user_id AND private.is_admin())
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Not authorized to cancel this booking' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status NOT IN ('request_submitted', 'under_review', 'quotation_sent', 'quotation_rejected', 'payment_pending') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Cannot cancel after payment submission' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.quotations
  SET status = 'expired'
  WHERE booking_id = p_booking_id AND status IN ('draft', 'sent');

  UPDATE public.bookings SET status = 'cancelled' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'cancelled', v_user_id, trim(p_remarks));
  PERFORM private.log_audit(v_user_id, 'CANCEL_BOOKING', 'bookings', p_booking_id, jsonb_build_object('old_status', v_b.status));

  IF v_user_id = v_b.customer_id AND v_b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(v_b.assigned_admin_id, p_booking_id, 'Booking Cancelled', 'Customer cancelled ' || v_b.booking_reference);
  ELSIF v_user_id <> v_b.customer_id THEN
    PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Booking Cancelled', 'Booking ' || v_b.booking_reference || ' was cancelled.');
  END IF;

  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'cancelled');
END;
$$;

-- Restrictive grants
REVOKE ALL ON FUNCTION
  public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB),
  public.start_booking_review(UUID),
  public.create_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ),
  public.update_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ),
  public.send_quotation(UUID),
  public.accept_quotation(UUID),
  public.reject_quotation(UUID, TEXT),
  public.expire_quotations(),
  public.cancel_booking(UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB),
  public.start_booking_review(UUID),
  public.create_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ),
  public.update_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ),
  public.send_quotation(UUID),
  public.accept_quotation(UUID),
  public.reject_quotation(UUID, TEXT),
  public.expire_quotations(),
  public.cancel_booking(UUID, TEXT)
TO authenticated;
