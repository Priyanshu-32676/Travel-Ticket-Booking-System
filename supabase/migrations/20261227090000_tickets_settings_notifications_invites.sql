-- 20261227090000_tickets_settings_notifications_invites.sql
-- Phase 6A: Tickets (confirm before upload), Agency Settings, Train/Tatkal fields, Notifications/Realtime

-- 1. Private storage buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'confirmed-tickets', 'confirmed-tickets', false, 20971520,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'agency-assets', 'agency-assets', false, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Realtime publication for notifications
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END;
$$;

-- 3. Issue #3 Train & Tatkal schema extensions (preserving historical Hotel/Other rows)
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_type TEXT CHECK (booking_type IS NULL OR booking_type IN ('normal', 'tatkal')),
  ADD COLUMN IF NOT EXISTS train_number_or_name TEXT,
  ADD COLUMN IF NOT EXISTS train_class TEXT CHECK (train_class IS NULL OR train_class IN ('1A','2A','3A','3E','CC','EC','SL','2S')),
  ADD COLUMN IF NOT EXISTS boarding_station TEXT;

ALTER TABLE public.agency_settings
  ADD COLUMN IF NOT EXISTS tatkal_customer_cutoff_label TEXT,
  ADD COLUMN IF NOT EXISTS tatkal_max_passengers INTEGER NOT NULL DEFAULT 4 CHECK (tatkal_max_passengers > 0);

-- 4. Updated create_booking (drop old 7-arg signature to avoid overload ambiguity)
DROP FUNCTION IF EXISTS public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB);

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

  IF p_travel_type = 'Train' THEN
    IF p_booking_type IS NOT NULL AND p_booking_type NOT IN ('normal', 'tatkal') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid booking_type' USING ERRCODE = 'P0001';
    END IF;
    IF p_train_class IS NOT NULL AND p_train_class NOT IN ('1A','2A','3A','3E','CC','EC','SL','2S') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid train_class' USING ERRCODE = 'P0001';
    END IF;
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

-- 5. start_booking_processing
CREATE OR REPLACE FUNCTION public.start_booking_processing(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'payment_verified' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be payment_verified' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND customer_id = v_b.customer_id AND status = 'verified') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Verified payment required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings SET status = 'booking_in_progress' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'booking_in_progress', v_admin_id, 'Started booking processing');
  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Booking In Progress', 'Your booking ' || v_b.booking_reference || ' is being processed.');
  PERFORM private.log_audit(v_admin_id, 'START_BOOKING_PROCESSING', 'bookings', p_booking_id, '{}'::jsonb);

  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'booking_in_progress');
END;
$$;

-- 6. confirm_booking (confirmed BEFORE ticket upload per Issue #3)
CREATE OR REPLACE FUNCTION public.confirm_booking(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.assigned_admin_id IS DISTINCT FROM v_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'booking_in_progress' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be booking_in_progress' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Verified payment required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings SET status = 'confirmed' WHERE id = p_booking_id;

  PERFORM private.log_booking_status(p_booking_id, v_b.status, 'confirmed', v_admin_id, 'Booking confirmed');
  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Booking Confirmed', 'Booking ' || v_b.booking_reference || ' is confirmed. Your ticket will appear here soon.');
  PERFORM private.log_audit(v_admin_id, 'CONFIRM_BOOKING', 'bookings', p_booking_id, '{}'::jsonb);

  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'confirmed');
END;
$$;

-- 7. Server-only ticket finalization (requires confirmed booking per Issue #3)
CREATE OR REPLACE FUNCTION public.finalize_ticket_upload(
  p_admin_id UUID,
  p_booking_id UUID,
  p_ticket_number TEXT,
  p_file_path TEXT,
  p_file_name TEXT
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

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.assigned_admin_id IS DISTINCT FROM p_admin_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'confirmed' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be confirmed before ticket upload' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE booking_id = p_booking_id AND status = 'verified') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Verified payment required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.tickets (booking_id, ticket_number, file_path, file_name, uploaded_by)
  VALUES (p_booking_id, NULLIF(trim(COALESCE(p_ticket_number, '')), ''), p_file_path, p_file_name, p_admin_id)
  RETURNING id INTO v_ticket_id;

  PERFORM private.notify_user(v_b.customer_id, p_booking_id, 'Ticket Available', 'Your confirmed ticket for ' || v_b.booking_reference || ' is ready to download.');
  PERFORM private.log_audit(p_admin_id, 'UPLOAD_CONFIRMED_TICKET', 'tickets', v_ticket_id, jsonb_build_object('booking_id', p_booking_id));

  RETURN jsonb_build_object('ticket_id', v_ticket_id, 'booking_id', p_booking_id);
END;
$$;

-- 8. update_agency_settings
CREATE OR REPLACE FUNCTION public.update_agency_settings(
  p_agency_name TEXT,
  p_phone TEXT,
  p_email TEXT,
  p_address TEXT DEFAULT NULL,
  p_upi_id TEXT DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_tatkal_customer_cutoff_label TEXT DEFAULT NULL,
  p_tatkal_max_passengers INTEGER DEFAULT 4
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_id UUID;
  v_updated_at TIMESTAMPTZ;
BEGIN
  IF v_admin_id IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(trim(COALESCE(p_agency_name, '')), '') IS NULL
     OR NULLIF(trim(COALESCE(p_phone, '')), '') IS NULL
     OR NULLIF(trim(COALESCE(p_email, '')), '') IS NULL
     OR p_currency !~ '^[A-Z]{3}$'
     OR p_tatkal_max_passengers IS NULL OR p_tatkal_max_passengers < 1 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid agency settings' USING ERRCODE = 'P0001';
  END IF;

  SELECT id INTO v_id FROM public.agency_settings LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.agency_settings (agency_name, phone, email, address, upi_id, currency, tatkal_customer_cutoff_label, tatkal_max_passengers, updated_by)
    VALUES (trim(p_agency_name), trim(p_phone), trim(p_email), NULLIF(trim(COALESCE(p_address, '')), ''), NULLIF(trim(COALESCE(p_upi_id, '')), ''), p_currency, p_tatkal_customer_cutoff_label, p_tatkal_max_passengers, v_admin_id)
    RETURNING id, updated_at INTO v_id, v_updated_at;
  ELSE
    UPDATE public.agency_settings
    SET agency_name = trim(p_agency_name),
        phone = trim(p_phone),
        email = trim(p_email),
        address = NULLIF(trim(COALESCE(p_address, '')), ''),
        upi_id = NULLIF(trim(COALESCE(p_upi_id, '')), ''),
        currency = p_currency,
        tatkal_customer_cutoff_label = p_tatkal_customer_cutoff_label,
        tatkal_max_passengers = p_tatkal_max_passengers,
        updated_by = v_admin_id
    WHERE id = v_id
    RETURNING updated_at INTO v_updated_at;
  END IF;

  PERFORM private.log_audit(v_admin_id, 'UPDATE_AGENCY_SETTINGS', 'agency_settings', v_id, jsonb_build_object('currency', p_currency));
  RETURN jsonb_build_object('id', v_id, 'updated_at', v_updated_at);
END;
$$;

-- 9. Server-only agency asset finalization
CREATE OR REPLACE FUNCTION public.finalize_agency_asset(
  p_admin_id UUID,
  p_asset_type TEXT,
  p_file_path TEXT
)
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

  SELECT id INTO v_id FROM public.agency_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIGURATION_REQUIRED: agency_settings must be configured first' USING ERRCODE = 'P0001';
  END IF;

  IF p_asset_type = 'logo' THEN
    UPDATE public.agency_settings SET logo_path = p_file_path, updated_by = p_admin_id WHERE id = v_id;
  ELSIF p_asset_type = 'payment_qr' THEN
    UPDATE public.agency_settings SET payment_qr_path = p_file_path, updated_by = p_admin_id WHERE id = v_id;
  ELSE
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid asset_type' USING ERRCODE = 'P0001';
  END IF;

  PERFORM private.log_audit(p_admin_id, 'UPDATE_AGENCY_ASSET', 'agency_settings', v_id, jsonb_build_object('asset_type', p_asset_type));
  RETURN jsonb_build_object('id', v_id, 'asset_type', p_asset_type);
END;
$$;

-- 10. mark_notification_read
CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_n public.notifications%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_authenticated_verified() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified user required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_n FROM public.notifications WHERE id = p_notification_id FOR UPDATE;
  IF NOT FOUND OR v_n.user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Notification not found or not owned by caller' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_n.is_read THEN
    UPDATE public.notifications SET is_read = true WHERE id = p_notification_id;
  END IF;

  RETURN jsonb_build_object('notification_id', p_notification_id, 'is_read', true);
END;
$$;

-- Grants
REVOKE ALL ON FUNCTION
  public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT),
  public.start_booking_processing(UUID),
  public.confirm_booking(UUID),
  public.update_agency_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER),
  public.mark_notification_read(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT),
  public.start_booking_processing(UUID),
  public.confirm_booking(UUID),
  public.update_agency_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER),
  public.mark_notification_read(UUID)
TO authenticated;

REVOKE ALL ON FUNCTION
  public.finalize_ticket_upload(UUID, UUID, TEXT, TEXT, TEXT),
  public.finalize_agency_asset(UUID, TEXT, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.finalize_ticket_upload(UUID, UUID, TEXT, TEXT, TEXT),
  public.finalize_agency_asset(UUID, TEXT, TEXT)
TO service_role;
