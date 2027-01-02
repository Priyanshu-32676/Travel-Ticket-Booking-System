-- Flights: what the customer needs and what is offered. A changed fare, more time, and quotations that expire by themselves.
-- Buses: "Coming soon" behind one switch. Nothing is deleted; bookings of all kinds stay as they are.

ALTER TABLE public.bookings ADD COLUMN flight JSONB CHECK (flight IS NULL OR (travel_type = 'Flight' AND jsonb_typeof(flight) = 'object' AND pg_column_size(flight) < 2000));
ALTER TABLE public.quotations ADD COLUMN offer JSONB CHECK (offer IS NULL OR (jsonb_typeof(offer) = 'object' AND pg_column_size(offer) < 8000));
ALTER TABLE public.agency_settings ADD COLUMN bus_bookings_enabled BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.bookings.flight IS 'What the customer asked for: cabin, time of day, stops, baggage, airline, flexible days';
COMMENT ON COLUMN public.quotations.offer IS 'The flight that is offered: airline, number, times, baggage, cancellation terms';

-- Customers who want to know when a service opens.
CREATE TABLE public.service_waitlist (
  service TEXT NOT NULL CHECK (service IN ('bus')),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  told_at TIMESTAMPTZ,
  PRIMARY KEY (service, user_id)
);
ALTER TABLE public.service_waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_waitlist FROM PUBLIC, anon, authenticated;

-- Only the fields we know, with the values we know. Anything else is refused or dropped.
CREATE FUNCTION private.flight_wish(p JSONB) RETURNS JSONB LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE v_days TEXT := coalesce(p->>'flexible_days', '0');
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN jsonb_build_object('cabin', 'economy', 'time', 'any', 'stops', 'any', 'baggage', 'checked', 'flexible_days', 0); END IF;
  IF coalesce(p->>'cabin', 'economy') NOT IN ('economy', 'premium_economy', 'business', 'first') OR coalesce(p->>'time', 'any') NOT IN ('any', 'morning', 'afternoon', 'evening', 'night')
     OR coalesce(p->>'stops', 'any') NOT IN ('any', 'nonstop') OR coalesce(p->>'baggage', 'checked') NOT IN ('cabin', 'checked', 'extra') OR v_days !~ '^[0-3]$' OR length(p->>'airline') > 80 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Check the flight details' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('cabin', coalesce(p->>'cabin', 'economy'), 'time', coalesce(p->>'time', 'any'), 'stops', coalesce(p->>'stops', 'any'),
    'baggage', coalesce(p->>'baggage', 'checked'), 'flexible_days', v_days::integer, 'airline', nullif(trim(p->>'airline'), '')));
END $$;

CREATE FUNCTION private.flight_offer(p JSONB) RETURNS JSONB LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE k TEXT; v JSONB := '{}';
BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  IF jsonb_typeof(p) <> 'object' OR nullif(trim(coalesce(p->>'airline', '')), '') IS NULL OR nullif(trim(coalesce(p->>'flight_number', '')), '') IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Airline and flight number are needed' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(p->>'cabin', 'economy') NOT IN ('economy', 'premium_economy', 'business', 'first') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the cabin class' USING ERRCODE = 'P0001'; END IF;
  FOREACH k IN ARRAY ARRAY['airline', 'flight_number', 'departs_at', 'arrives_at', 'cabin', 'stops', 'baggage', 'return_flight', 'cancellation'] LOOP
    IF length(p->>k) > (CASE WHEN k = 'cancellation' THEN 1000 WHEN k IN ('baggage', 'return_flight') THEN 200 ELSE 80 END) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Text is too long' USING ERRCODE = 'P0001'; END IF;
    -- The times on a ticket are those of the airport, so they are kept as written and not converted.
    IF k IN ('departs_at', 'arrives_at') AND nullif(p->>k, '') IS NOT NULL AND p->>k !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the flight times' USING ERRCODE = 'P0001'; END IF;
    IF nullif(trim(p->>k), '') IS NOT NULL THEN v := v || jsonb_build_object(k, trim(p->>k)); END IF;
  END LOOP;
  RETURN v;
END $$;

-- The same function as before with one more, optional, argument. A second function with this name would make calls ambiguous.
DROP FUNCTION public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION public.create_booking(p_travel_type TEXT, p_source TEXT, p_destination TEXT, p_journey_date DATE, p_return_date DATE DEFAULT NULL, p_special_requirements TEXT DEFAULT NULL,
  p_passengers JSONB DEFAULT '[]', p_booking_type TEXT DEFAULT NULL, p_train_number_or_name TEXT DEFAULT NULL, p_train_class TEXT DEFAULT NULL, p_boarding_station TEXT DEFAULT NULL, p_flight JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    booking_type, train_number_or_name, train_class, boarding_station, flight
  )
  VALUES (
    v_user_id, p_travel_type, trim(p_source), trim(p_destination), p_journey_date, p_return_date,
    v_count, NULLIF(trim(COALESCE(p_special_requirements, '')), ''), 'request_submitted',
    CASE WHEN p_travel_type = 'Train' THEN COALESCE(p_booking_type, 'normal') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_train_number_or_name, '')), '') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_train_class, '')), '') ELSE NULL END,
    CASE WHEN p_travel_type = 'Train' THEN NULLIF(trim(COALESCE(p_boarding_station, '')), '') ELSE NULL END,
    CASE WHEN p_travel_type = 'Flight' THEN private.flight_wish(p_flight) ELSE NULL END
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
END $$;

DROP FUNCTION public.create_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ);
CREATE FUNCTION public.create_quotation(p_booking_id UUID, p_amount NUMERIC, p_service_charge NUMERIC DEFAULT 0.00, p_notes TEXT DEFAULT NULL, p_valid_until TIMESTAMPTZ DEFAULT now() + interval '48 hours', p_offer JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

  INSERT INTO public.quotations (booking_id, amount, service_charge, currency, notes, status, valid_until, created_by, offer)
  VALUES (p_booking_id, p_amount, p_service_charge, v_currency, p_notes, 'draft', p_valid_until, v_admin_id,
    CASE WHEN v_booking.travel_type = 'Flight' THEN private.flight_offer(p_offer) END)
  RETURNING id, total_amount INTO v_q_id, v_total;

  PERFORM private.log_audit(v_admin_id, 'CREATE_QUOTATION', 'quotations', v_q_id, jsonb_build_object('booking_id', p_booking_id, 'total_amount', v_total));

  RETURN jsonb_build_object('quotation_id', v_q_id, 'total_amount', v_total, 'status', 'draft');
END $$;

-- The fare changed, or the draft was wrong: the old quotation closes and the booking goes back to review for a new one.
-- After the payment page was opened, Razorpay holds an order for the old price that can still be paid. Then only more time is possible.
CREATE FUNCTION public.revise_quotation(p_quotation_id UUID, p_reason TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := auth.uid(); q public.quotations%ROWTYPE; b public.bookings%ROWTYPE; v_why TEXT := coalesce(nullif(left(trim(p_reason), 300), ''), 'The fare changed');
BEGIN
  IF v_me IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = (SELECT booking_id FROM public.quotations WHERE id = p_quotation_id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF b.assigned_admin_id IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001'; END IF;
  IF q.status = 'draft' AND b.status = 'under_review' THEN
    DELETE FROM public.quotations WHERE id = q.id; -- the customer never saw it
    PERFORM private.log_audit(v_me, 'DISCARD_DRAFT_QUOTATION', 'quotations', q.id, jsonb_build_object('booking_id', b.id, 'total_amount', q.total_amount));
    RETURN jsonb_build_object('booking_id', b.id, 'status', b.status);
  END IF;
  IF NOT ((q.status = 'sent' AND b.status = 'quotation_sent') OR (q.status = 'accepted' AND b.status = 'payment_pending')) THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: This quotation can no longer be changed' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.razorpay_orders WHERE booking_id = b.id) OR EXISTS (SELECT 1 FROM public.payments WHERE booking_id = b.id AND status <> 'rejected') THEN
    RAISE EXCEPTION 'PAYMENT_STARTED: The customer has opened the payment page for this price' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.quotations SET status = 'expired' WHERE id = q.id;
  UPDATE public.bookings SET status = 'under_review' WHERE id = b.id;
  PERFORM private.log_booking_status(b.id, b.status, 'under_review', v_me, 'Quotation withdrawn: ' || v_why);
  PERFORM private.notify_user(b.customer_id, b.id, 'New Quotation Coming', 'The quotation for ' || b.booking_reference || ' is no longer valid: ' || v_why || '. We will send you a new one. Nothing was charged.');
  PERFORM private.log_audit(v_me, 'REVISE_QUOTATION', 'quotations', q.id, jsonb_build_object('booking_id', b.id, 'old_total', q.total_amount, 'was', q.status, 'reason', v_why));
  RETURN jsonb_build_object('booking_id', b.id, 'status', 'under_review');
END $$;

-- More time at the same price. Works also when the payment page was opened, because the amount of the order stays right.
CREATE FUNCTION public.extend_quotation(p_quotation_id UUID, p_valid_until TIMESTAMPTZ) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := auth.uid(); q public.quotations%ROWTYPE; b public.bookings%ROWTYPE;
BEGIN
  IF v_me IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = (SELECT booking_id FROM public.quotations WHERE id = p_quotation_id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Quotation not found' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF b.assigned_admin_id IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking not assigned to caller' USING ERRCODE = 'P0001'; END IF;
  IF NOT ((q.status = 'sent' AND b.status = 'quotation_sent') OR (q.status = 'accepted' AND b.status IN ('payment_pending', 'payment_rejected'))) THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: This quotation can no longer be changed' USING ERRCODE = 'P0001';
  END IF;
  IF p_valid_until IS NULL OR p_valid_until <= greatest(clock_timestamp(), q.valid_until) OR p_valid_until > now() + interval '30 days' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Choose a later time, at most 30 days from now' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.quotations SET valid_until = p_valid_until WHERE id = q.id;
  PERFORM private.notify_user(b.customer_id, b.id, 'More Time For Your Quotation', 'You can ' || CASE WHEN q.status = 'sent' THEN 'answer' ELSE 'pay' END || ' the quotation for ' || b.booking_reference
    || ' until ' || to_char(p_valid_until AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') || '. The price is the same.');
  PERFORM private.log_audit(v_me, 'EXTEND_QUOTATION', 'quotations', q.id, jsonb_build_object('booking_id', b.id, 'from', q.valid_until, 'to', p_valid_until));
  RETURN jsonb_build_object('quotation_id', q.id, 'valid_until', p_valid_until);
END $$;

-- Every 10 minutes: quotations whose time is over. An accepted one closes only while no payment was started.
-- Records that expired more than a week ago stay as they are; staff can still give them more time.
CREATE FUNCTION private.expire_old_quotations() RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r RECORD; n INTEGER := 0;
BEGIN
  FOR r IN SELECT q.id, q.status AS was, b.id AS booking_id, b.status, b.customer_id, b.assigned_admin_id, b.booking_reference
    FROM public.quotations q JOIN public.bookings b ON b.id = q.booking_id
    WHERE q.valid_until <= clock_timestamp() AND q.valid_until > now() - interval '7 days'
      AND q.created_at > '2026-12-31 18:00:00+00' -- older bookings were made without this rule; staff decide about them
      AND ((q.status = 'sent' AND b.status = 'quotation_sent') OR (q.status = 'accepted' AND b.status = 'payment_pending'))
      AND NOT EXISTS (SELECT 1 FROM public.razorpay_orders o WHERE o.booking_id = b.id)
      AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id = b.id AND p.status <> 'rejected')
    ORDER BY q.valid_until LIMIT 200 FOR UPDATE OF b, q SKIP LOCKED
  LOOP
    UPDATE public.quotations SET status = 'expired' WHERE id = r.id;
    UPDATE public.bookings SET status = 'under_review' WHERE id = r.booking_id;
    PERFORM private.log_booking_status(r.booking_id, r.status, 'under_review', coalesce(r.assigned_admin_id, r.customer_id), 'Quotation expired (automatic)');
    PERFORM private.notify_user(r.customer_id, r.booking_id, 'Quotation Expired', 'The quotation for ' || r.booking_reference || ' has expired. Nothing was charged. We will check the fare again and send you a new one.');
    IF r.assigned_admin_id IS NOT NULL THEN PERFORM private.notify_user(r.assigned_admin_id, r.booking_id, 'Quotation Expired', 'The quotation for ' || r.booking_reference || ' has expired. Please check the fare again.'); END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- While the switch is off: no new bus request, no bus quotation, no bus payment. What is already paid goes on.
CREATE FUNCTION private.guard_bus() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_type TEXT;
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN v_type := to_jsonb(NEW)->>'travel_type';
  ELSE SELECT travel_type INTO v_type FROM public.bookings WHERE id = (to_jsonb(NEW)->>'booking_id')::uuid; END IF;
  IF v_type = 'Bus' AND NOT coalesce((SELECT bus_bookings_enabled FROM public.agency_settings LIMIT 1), false) THEN
    RAISE EXCEPTION 'COMING_SOON: Bus booking has not started yet' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_bus BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.guard_bus();
CREATE TRIGGER guard_bus BEFORE INSERT ON public.quotations FOR EACH ROW EXECUTE FUNCTION private.guard_bus();
CREATE TRIGGER guard_bus BEFORE INSERT ON public.razorpay_orders FOR EACH ROW EXECUTE FUNCTION private.guard_bus();

-- "Notify me": p_on true or false changes it, NULL only asks.
CREATE FUNCTION public.bus_waitlist(p_on BOOLEAN DEFAULT NULL) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_authenticated_verified() THEN RAISE EXCEPTION 'AUTH_REQUIRED: Sign in first' USING ERRCODE = 'P0001'; END IF;
  IF p_on THEN INSERT INTO public.service_waitlist (service, user_id) VALUES ('bus', auth.uid()) ON CONFLICT DO NOTHING;
  ELSIF p_on = false THEN DELETE FROM public.service_waitlist WHERE service = 'bus' AND user_id = auth.uid() AND told_at IS NULL; END IF;
  RETURN EXISTS (SELECT 1 FROM public.service_waitlist WHERE service = 'bus' AND user_id = auth.uid() AND told_at IS NULL);
END $$;

CREATE FUNCTION public.get_service_settings() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('bus_enabled', coalesce((SELECT bus_bookings_enabled FROM public.agency_settings LIMIT 1), false),
    'bus_waiting', (SELECT count(*) FROM public.service_waitlist WHERE service = 'bus' AND told_at IS NULL), 'can_change', private.is_ride_super_admin());
END $$;

-- Turning it on tells everyone who asked: a notice at once, and an e-mail, 80 a day so that ticket e-mails keep their place in the free quota.
CREATE FUNCTION public.set_bus_bookings(p_on BOOLEAN, p_note TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v_id UUID; v_was BOOLEAN; v_told INTEGER := 0;
BEGIN
  PERFORM private.need_identity();
  IF p_on IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: On or off' USING ERRCODE = 'P0001'; END IF;
  SELECT id, bus_bookings_enabled INTO v_id, v_was FROM public.agency_settings LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CONFIGURATION_REQUIRED: agency_settings not configured' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.agency_settings SET bus_bookings_enabled = p_on, updated_by = v_me WHERE id = v_id;
  IF p_on AND NOT v_was THEN
    INSERT INTO public.notifications (user_id, title, message)
      SELECT user_id, 'Bus Booking Is Open', 'You asked us to tell you: you can now request bus tickets on YatraSetu.' FROM public.service_waitlist WHERE service = 'bus' AND told_at IS NULL;
    INSERT INTO public.email_outbox (event_type, recipient_user_id, event_reference, idempotency_key, next_retry_at)
      SELECT 'BUS_OPEN', user_id, 'bus', 'BUS_OPEN:' || user_id, now() + interval '1 day' * ((row_number() OVER (ORDER BY created_at) - 1) / 80) FROM public.service_waitlist WHERE service = 'bus' AND told_at IS NULL
      ON CONFLICT (idempotency_key) DO NOTHING;
    UPDATE public.service_waitlist SET told_at = now() WHERE service = 'bus' AND told_at IS NULL;
    GET DIAGNOSTICS v_told = ROW_COUNT;
  END IF;
  PERFORM private.log_audit(v_me, 'SET_BUS_BOOKINGS', 'agency_settings', v_id, jsonb_build_object('from', v_was, 'enabled', p_on, 'told', v_told, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('bus_enabled', p_on, 'told', v_told);
END $$;

CREATE OR REPLACE FUNCTION public.get_public_agency_info() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'agency_name', agency_name, 'phone', phone, 'email', email, 'address', address, 'logo_path', logo_path,
      'tatkal_customer_cutoff_label', tatkal_customer_cutoff_label, 'tatkal_max_passengers', tatkal_max_passengers,
      'terms_and_conditions', terms_and_conditions, 'privacy_policy', privacy_policy, 'refund_policy', refund_policy,
      'payment_instructions', payment_instructions, 'bus_enabled', bus_bookings_enabled)
    FROM public.agency_settings LIMIT 1), '{}'::jsonb);
$$;

REVOKE ALL ON FUNCTION private.flight_wish(JSONB), private.flight_offer(JSONB), private.expire_old_quotations(), private.guard_bus() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB), public.create_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ, JSONB),
  public.revise_quotation(UUID, TEXT), public.extend_quotation(UUID, TIMESTAMPTZ), public.bus_waitlist(BOOLEAN), public.get_service_settings(), public.set_bus_bookings(BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking(TEXT, TEXT, TEXT, DATE, DATE, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB), public.create_quotation(UUID, NUMERIC, NUMERIC, TEXT, TIMESTAMPTZ, JSONB),
  public.revise_quotation(UUID, TEXT), public.extend_quotation(UUID, TIMESTAMPTZ), public.bus_waitlist(BOOLEAN), public.get_service_settings(), public.set_bus_bookings(BOOLEAN, TEXT) TO authenticated;

DO $$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN PERFORM cron.schedule('expire-quotations-every-10-minutes', '4-59/10 * * * *', 'SELECT private.expire_old_quotations()'); END IF;
END $$;
NOTIFY pgrst, 'reload schema';
