-- RideMate: operational control in RideMate Admin > Settings (owner's decision, 31 December 2026).
-- 1. The passenger pays after the ride, or before it if a Super Admin chooses so.
-- 2. The blanket lock of ten approvals is gone. Two stay, because the law and the payment provider ask for them:
--    the State licence (or a written legal opinion) and the written approval of Razorpay. The rest is shown as duties and advice.
-- 3. Switches for cars, bikes, scooties, publishing and passenger requests, a limit for fraud assistance, and a Super Admin role.
-- No existing switch changes its state. No customer data is changed or deleted. Ticket payments are not touched.

-- 1. New settings --------------------------------------------------------------------
ALTER TABLE public.ride_feature_flags
  ADD COLUMN car_pooling_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN bike_pooling_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN scooty_pooling_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN ride_publishing_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN passenger_requests_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN payment_timing TEXT NOT NULL DEFAULT 'after' CHECK (payment_timing IN ('before', 'after')),
  -- The published Fraud Assistance Policy promises at most 1,000 rupees, so no setting goes above it.
  ADD COLUMN fraud_assistance_max_paise INTEGER NOT NULL DEFAULT 100000 CHECK (fraud_assistance_max_paise BETWEEN 100 AND 100000),
  DROP CONSTRAINT ride_feature_flags_car_fee_percent_check,
  DROP CONSTRAINT ride_feature_flags_two_wheeler_fee_percent_check,
  DROP CONSTRAINT ride_feature_flags_transaction_fee_paise_check,
  ADD CONSTRAINT ride_feature_flags_car_fee_percent_check CHECK (car_fee_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT ride_feature_flags_two_wheeler_fee_percent_check CHECK (two_wheeler_fee_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT ride_feature_flags_transaction_fee_paise_check CHECK (transaction_fee_paise BETWEEN 0 AND 10000);
ALTER TABLE public.rides
  DROP CONSTRAINT rides_platform_fee_percent_check,
  DROP CONSTRAINT rides_transaction_fee_paise_check,
  ADD CONSTRAINT rides_platform_fee_percent_check CHECK (platform_fee_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT rides_transaction_fee_paise_check CHECK (transaction_fee_paise BETWEEN 0 AND 10000);
GRANT SELECT (car_pooling_enabled, bike_pooling_enabled, scooty_pooling_enabled, ride_publishing_enabled, passenger_requests_enabled, payment_timing, fraud_assistance_max_paise)
  ON public.ride_feature_flags TO anon, authenticated;
GRANT SELECT (maintenance_mode) ON public.ride_feature_flags TO anon;
-- Fixed when the seat is asked for, so a later change never surprises somebody who has booked.
ALTER TABLE public.ride_bookings ADD COLUMN payment_timing TEXT NOT NULL DEFAULT 'after' CHECK (payment_timing IN ('before', 'after'));

-- 2. Super Admin: changes settings. Other reviewers keep checking documents, complaints and payments ------
ALTER TABLE public.ride_reviewers ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT false;
UPDATE public.ride_reviewers SET is_super_admin = true WHERE is_active AND revoked_at IS NULL; -- they could change every setting until now
CREATE FUNCTION private.is_ride_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(private.is_ride_reviewer(), false) AND EXISTS (SELECT 1 FROM public.ride_reviewers WHERE user_id = auth.uid() AND is_super_admin);
$$;
CREATE FUNCTION private.require_ride_super_admin()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF NOT private.is_ride_super_admin() THEN RAISE EXCEPTION 'FORBIDDEN: Only a Super Admin can change settings' USING ERRCODE = 'P0001'; END IF;
  RETURN v_admin;
END;
$$;
REVOKE ALL ON FUNCTION private.is_ride_super_admin(), private.require_ride_super_admin() FROM PUBLIC, anon, authenticated;

-- 3. What is a lock, and what is a duty or advice -------------------------------------------
ALTER TABLE public.ride_compliance_items
  ADD COLUMN basis TEXT NOT NULL DEFAULT 'advice' CHECK (basis IN ('law', 'provider', 'duty', 'advice')),
  ADD COLUMN evidence TEXT NOT NULL DEFAULT '', ADD COLUMN steps TEXT NOT NULL DEFAULT '';
UPDATE public.ride_compliance_items c SET basis = n.basis, needed_for = n.needed, evidence = n.evidence, steps = n.steps
FROM (VALUES
  ('aggregator_position', 'law', ARRAY['public_rides_enabled', 'bookings_enabled', 'payments_enabled'],
    'The licence of the State, or a signed opinion of an advocate that RideMate needs none.',
    'Ask an advocate for transport law, or the State Transport Department. Name the States you want to open and say that you take a platform fee. Then record the reference here.'),
  ('payment_provider', 'provider', ARRAY['payments_enabled'],
    'A written answer of Razorpay, for example an e-mail or a support ticket, that your account may collect the driver''s share and that you pay the driver by UPI.',
    'Write to Razorpay support from your merchant account. Describe the flow: passenger pays you, you keep the platform fee, you send the share to the driver. Then record the ticket number here.'),
  ('grievance_officer', 'duty', ARRAY[]::text[], 'Name, designation and contact of the person.', 'Choose a person, publish the details in the complaints policy, then record it here.'),
  ('business_registration', 'duty', ARRAY[]::text[], 'Registration certificate with legal name and address.', 'Ask your accountant which form of business fits, then publish name and address on the website.'),
  ('tax_position', 'duty', ARRAY[]::text[], 'Written advice of a tax adviser on GST for the platform fee and the shared cost.', 'Show your tax adviser the fee of 20% and 8% and one example payment.'),
  ('insurance_position', 'advice', ARRAY[]::text[], 'Written advice of an insurer or insurance adviser.', 'Ask whether cost sharing affects the cover of drivers, passengers and the person behind the driver.'),
  ('two_wheeler_position', 'duty', ARRAY[]::text[], 'The rule or the licence of each State where bikes or scooties are open.', 'Ask about two-wheelers together with the State licence. Until then you can switch bikes and scooties off for a State.'),
  ('policies_approved', 'advice', ARRAY[]::text[], 'A letter or e-mail of the lawyer who has read the 32 policies.', 'Send the lawyer the link to /ridemate/policies.'),
  ('fraud_budget', 'advice', ARRAY[]::text[], 'A yearly amount from your own money.', 'Decide the amount before you switch on fraud assistance.'),
  ('fraud_procedure', 'advice', ARRAY[]::text[], 'A short note: who checks, who approves, who pays.', 'Write it down before the first request arrives.')
) AS n(key, basis, needed, evidence, steps) WHERE c.key = n.key;

CREATE OR REPLACE FUNCTION private.ride_compliance_missing(p_flag TEXT)
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(c.title ORDER BY c.sort), '{}') FROM public.ride_compliance_items c WHERE p_flag = ANY (c.needed_for) AND c.status <> 'documented';
$$;
CREATE OR REPLACE FUNCTION private.guard_ride_region()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.is_enabled AND (NEW.motorcycle_enabled OR NEW.scooter_enabled) AND NEW.cars_only THEN
    RAISE EXCEPTION 'CARS_ONLY: Pooling rules of this State cover motor cars only. Switch bikes and scooties off for %', initcap(NEW.state) USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
DROP FUNCTION private.ride_two_wheelers_open();

-- 4. Changing settings: Super Admin, a reason, and the old value in the audit log ---------------
CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag TEXT, p_enabled BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_missing TEXT[]; v_old BOOLEAN;
BEGIN
  IF p_enabled IS NULL OR p_flag IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'college_rides_enabled', 'cleanup_enabled', 'maintenance_mode', 'fraud_assistance_enabled',
    'car_pooling_enabled', 'bike_pooling_enabled', 'scooty_pooling_enabled', 'ride_publishing_enabled', 'passenger_requests_enabled') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Unknown setting' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  IF p_enabled THEN
    v_missing := private.ride_compliance_missing(p_flag);
    IF v_missing <> '{}' THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: First record this under Legal requirements: %', array_to_string(v_missing, ', ') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  SELECT (to_jsonb(f)->>p_flag)::boolean INTO v_old FROM public.ride_feature_flags f WHERE f.id = 1 FOR UPDATE;
  EXECUTE format('UPDATE public.ride_feature_flags SET %I = $1, updated_by = $2, updated_at = now() WHERE id = 1', p_flag) USING p_enabled, v_admin;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FLAG', p_flag, jsonb_build_object('from', v_old, 'enabled', p_enabled, 'note', trim(p_note)));
  RETURN jsonb_build_object('flag', p_flag, 'enabled', p_enabled);
END;
$$;

CREATE FUNCTION public.set_ride_payment_timing(p_timing TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old TEXT;
BEGIN
  IF p_timing IS NULL OR p_timing NOT IN ('before', 'after') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose before or after the ride' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  SELECT payment_timing INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET payment_timing = p_timing, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_PAYMENT_TIMING', 'payment_timing', jsonb_build_object('from', v_old, 'to', p_timing, 'note', trim(p_note)));
  RETURN jsonb_build_object('payment_timing', p_timing);
END;
$$;

CREATE FUNCTION public.set_ride_fraud_maximum(p_paise INTEGER, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old INTEGER;
BEGIN
  IF p_paise IS NULL OR p_paise NOT BETWEEN 100 AND 100000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use ₹1 to ₹1,000. The published Fraud Assistance Policy allows no more' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  SELECT fraud_assistance_max_paise INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET fraud_assistance_max_paise = p_paise, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FRAUD_MAXIMUM', 'fraud_assistance_max_paise', jsonb_build_object('from_paise', v_old, 'to_paise', p_paise, 'note', trim(p_note)));
  RETURN jsonb_build_object('fraud_assistance_max_paise', p_paise);
END;
$$;
REVOKE ALL ON FUNCTION public.set_ride_payment_timing(TEXT, TEXT), public.set_ride_fraud_maximum(INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ride_payment_timing(TEXT, TEXT), public.set_ride_fraud_maximum(INTEGER, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_ride_platform_fee(p_car numeric, p_two_wheeler numeric, p_transaction_paise integer, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_transaction_paise IS NULL
    OR p_car NOT BETWEEN 0 AND 100 OR p_two_wheeler NOT BETWEEN 0 AND 100 OR p_transaction_paise NOT BETWEEN 0 AND 10000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 100 percent, and a transaction fee of ₹0 to ₹100' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved the fee and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_feature_flags SET car_fee_percent = p_car, two_wheeler_fee_percent = p_two_wheeler, transaction_fee_paise = p_transaction_paise,
    updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FEE', 'platform_fee', jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'transaction_paise', p_transaction_paise, 'note', trim(p_note)));
  RETURN jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'transaction_paise', p_transaction_paise);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_contribution_rates(p_car integer, p_two_wheeler integer, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_car NOT BETWEEN 100 AND 3000 OR p_two_wheeler NOT BETWEEN 50 AND 1000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use ₹1 to ₹30 per km for cars and ₹0.50 to ₹10 for two-wheelers' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record how you worked out the rate (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_feature_flags SET car_paise_per_km = p_car, two_wheeler_paise_per_km = p_two_wheeler, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_RATES', 'contribution', jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'note', trim(p_note)));
  RETURN jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_region(p_state text, p_enabled boolean, p_motorcycle boolean, p_scooter boolean, p_car boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_state TEXT := lower(trim(p_state));
BEGIN
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record the legal or compliance basis (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by)
  VALUES (v_state, p_enabled, p_motorcycle, p_scooter, p_car, trim(p_note), v_admin)
  ON CONFLICT (state) DO UPDATE SET is_enabled = EXCLUDED.is_enabled, motorcycle_enabled = EXCLUDED.motorcycle_enabled,
    scooter_enabled = EXCLUDED.scooter_enabled, car_enabled = EXCLUDED.car_enabled, compliance_note = EXCLUDED.compliance_note,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_REGION', v_state,
    jsonb_build_object('enabled', p_enabled, 'motorcycle', p_motorcycle, 'scooter', p_scooter, 'car', p_car, 'note', trim(p_note)));
  RETURN jsonb_build_object('state', v_state, 'enabled', p_enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_compliance_item(p_key text, p_documented boolean, p_reference text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_flag TEXT; v_on BOOLEAN; v_off TEXT[] := '{}';
BEGIN
  IF p_documented IS NULL OR length(trim(coalesce(p_note, ''))) < 20 OR (p_documented AND length(trim(coalesce(p_reference, ''))) < 5) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Write the reference of the document, and who gave it and when (at least 20 characters)' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_compliance_items SET status = CASE WHEN p_documented THEN 'documented' ELSE 'open' END, reference = nullif(trim(p_reference), ''),
    note = trim(p_note), updated_by = v_admin, updated_at = now() WHERE key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_COMPLIANCE', p_key, jsonb_build_object('documented', p_documented, 'reference', trim(p_reference), 'note', trim(p_note)));
  IF NOT p_documented THEN
    FOREACH v_flag IN ARRAY ARRAY['public_rides_enabled', 'bookings_enabled', 'payments_enabled', 'fraud_assistance_enabled'] LOOP
      SELECT (to_jsonb(f)->>v_flag)::boolean INTO v_on FROM public.ride_feature_flags f WHERE f.id = 1;
      IF v_on AND private.ride_compliance_missing(v_flag) <> '{}' THEN
        PERFORM public.set_ride_feature_flag(v_flag, false, 'Switched off: ' || p_key || ' is no longer documented');
        v_off := v_off || v_flag;
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('key', p_key, 'documented', p_documented, 'switched_off', to_jsonb(v_off));
END;
$function$;

-- 5. The switches work in the database, not only on the screen ----------------------------
CREATE FUNCTION private.ride_type_open(p_type TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN p_type IN ('motorcycle', 'electric_motorcycle') THEN bike_pooling_enabled WHEN p_type IN ('scooter', 'electric_scooter') THEN scooty_pooling_enabled ELSE car_pooling_enabled END
  FROM public.ride_feature_flags WHERE id = 1;
$$;
CREATE FUNCTION private.require_ride_type(p_ride_id UUID)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT coalesce((SELECT private.ride_type_open(v.vehicle_type) FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id WHERE r.id = p_ride_id), false) THEN
    RAISE EXCEPTION 'VEHICLE_TYPE_CLOSED: Rides with this kind of vehicle are paused at the moment' USING ERRCODE = 'P0001';
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION private.guard_ride_use()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_TABLE_NAME = 'rides' THEN
    PERFORM private.require_ridemate_enabled('public');
    IF NOT (SELECT ride_publishing_enabled FROM public.ride_feature_flags WHERE id = 1) THEN
      RAISE EXCEPTION 'PUBLISHING_PAUSED: New rides cannot be published at the moment' USING ERRCODE = 'P0001';
    END IF;
    PERFORM private.require_ride_type(NEW.id);
    IF private.ride_restricted(NEW.rider_id, 'publishing_restriction') THEN
      RAISE EXCEPTION 'RESTRICTED: You cannot offer rides at the moment. Read the reason in the Safety Centre' USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT max(n) FROM (SELECT count(*) OVER (ORDER BY d RANGE BETWEEN CURRENT ROW AND interval '6 days 23:59:59' FOLLOWING) AS n FROM (
        SELECT NEW.departure_at AS d UNION ALL SELECT r.departure_at FROM public.rides r WHERE r.rider_id = NEW.rider_id AND r.id <> NEW.id AND r.status NOT IN ('DRAFT', 'CANCELLED')
          AND r.departure_at > NEW.departure_at - interval '7 days' AND r.departure_at < NEW.departure_at + interval '7 days') t) w) > 14 THEN
      RAISE EXCEPTION 'TOO_MANY_RIDES: You can offer at most 14 rides in 7 days. RideMate is for journeys you make anyway' USING ERRCODE = 'P0001';
    END IF;
  ELSIF private.ride_restricted(NEW.passenger_id, 'booking_restriction') THEN
    RAISE EXCEPTION 'RESTRICTED: You cannot book or request rides at the moment. Read the reason in the Safety Centre' USING ERRCODE = 'P0001';
  END IF;
  IF TG_TABLE_NAME = 'ride_bookings' THEN PERFORM private.require_ride_type(NEW.ride_id);
  ELSIF TG_TABLE_NAME = 'ride_passenger_requests' THEN PERFORM private.require_ride_requests(); END IF;
  RETURN NEW;
END;
$function$;
CREATE FUNCTION private.require_ride_requests()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (SELECT passenger_requests_enabled FROM public.ride_feature_flags WHERE id = 1) THEN
    RAISE EXCEPTION 'REQUESTS_PAUSED: Ride requests are paused at the moment' USING ERRCODE = 'P0001';
  END IF;
END;
$$;
CREATE FUNCTION private.guard_ride_invite()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_requests();
  PERFORM private.require_ride_type(NEW.ride_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_invite_guard BEFORE INSERT ON public.ride_request_invites FOR EACH ROW EXECUTE FUNCTION private.guard_ride_invite();
REVOKE ALL ON FUNCTION private.ride_type_open(TEXT), private.require_ride_type(UUID), private.require_ride_requests(), private.guard_ride_invite() FROM PUBLIC, anon, authenticated;

-- Rides of a paused kind are not offered in the search. Rides that are already booked go on.
CREATE OR REPLACE FUNCTION public.get_matching_rides(p_pickup_lat double precision, p_pickup_lon double precision, p_dest_lat double precision, p_dest_lon double precision, p_desired_departure_at timestamp with time zone, p_required_seats integer DEFAULT 1, p_radius_meters integer DEFAULT 5000, p_window_minutes integer DEFAULT 180, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH q AS (
    SELECT extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326) AS a,
      extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326) AS b,
      least(20000, greatest(500, p_radius_meters)) AS radius,
      make_interval(mins => least(720, greatest(15, p_window_minutes))) AS win
  ), near AS (
    SELECT r.*, g.is_provisional,
      extensions.ST_Distance(g.route_line, q.a::extensions.geography) AS pickup_m,
      extensions.ST_Distance(g.route_line, q.b::extensions.geography) AS drop_m,
      extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.a) AS f,
      extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.b) AS t,
      extensions.ST_DWithin(r.pickup_point, q.a::extensions.geography, 500)
        AND extensions.ST_DWithin(r.destination_point, q.b::extensions.geography, 500) AS exact
    FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id, q
    WHERE private.ride_access_allowed()
      AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
      AND r.departure_at > now() AND r.departure_at BETWEEN p_desired_departure_at - q.win AND p_desired_departure_at + q.win
      AND extensions.ST_DWithin(g.route_line, q.a::extensions.geography, q.radius)
      AND extensions.ST_DWithin(g.route_line, q.b::extensions.geography, q.radius)
  ), fit AS (
    SELECT n.*, private.ride_free_seats(n.id, n.f, n.t) AS free,
      abs(extract(epoch FROM n.departure_at - p_desired_departure_at)) / 60 AS gap_min
    FROM near n WHERE n.f < n.t AND NOT private.ride_blocked(auth.uid(), n.rider_id)
      AND private.ride_driver_ready(n.rider_id, n.vehicle_id, (n.departure_at AT TIME ZONE 'Asia/Kolkata')::date)
  )
  SELECT jsonb_build_object(
    'ride_id', x.id, 'ride_reference', x.ride_reference,
    'pickup_name', x.pickup_name, 'destination_name', x.destination_name,
    -- Rounded to roughly 1 km: exact points are shown only after confirmation.
    'pickup_lat', round(x.pickup_lat::numeric, 2), 'pickup_lon', round(x.pickup_lon::numeric, 2),
    'dest_lat', round(x.destination_lat::numeric, 2), 'dest_lon', round(x.destination_lon::numeric, 2),
    'departure_at', x.departure_at, 'remaining_seats', x.free,
    'match_label', CASE WHEN x.exact THEN 'Exact Match' WHEN x.pickup_m <= 500 AND x.drop_m <= 500 THEN 'On Your Route' ELSE 'Nearby Pickup' END,
    'pickup_walk_meters', round(x.pickup_m), 'drop_walk_meters', round(x.drop_m), 'time_gap_minutes', round(x.gap_min),
    'is_provisional', x.is_provisional, 'visibility', x.visibility, 'max_detour_meters', x.max_detour_meters, 'waiting_time_minutes', x.waiting_time_minutes,
    'vehicle_type', v.vehicle_type, 'manufacturer', v.manufacturer, 'model', v.model,
    'masked_registration', private.mask_registration(v.registration_number),
    'helmet_available', x.helmet_available, 'luggage_allowance', x.luggage_allowance,
    'instant_booking', x.instant_booking, 'ac_available', x.ac_available,
    'distance_km', round(x.route_distance_meters * (x.t - x.f)::numeric / 1000, 1),
    'duration_minutes', round(x.route_duration_seconds * (x.t - x.f) / 60),
    'driver', private.ride_public_person(x.rider_id)
  )
  FROM fit x JOIN public.ride_vehicles v ON v.id = x.vehicle_id
  WHERE x.free >= greatest(1, p_required_seats) AND private.ride_type_open(v.vehicle_type)
  ORDER BY (x.pickup_m + x.drop_m) / 1000 + x.gap_min / 15, x.departure_at, x.id
  LIMIT 20 OFFSET least(1000, greatest(0, p_offset));
$function$;

CREATE OR REPLACE FUNCTION public.get_nearby_rides(p_lat double precision, p_lon double precision, p_radius_meters integer DEFAULT 10000)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH near AS (
    SELECT r.*, extensions.ST_Distance(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography) AS m
    FROM public.rides r
    WHERE private.ride_access_allowed() AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
      AND r.departure_at > now() AND r.departure_at < now() + interval '48 hours'
      AND extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography, least(25000, greatest(1000, p_radius_meters)))
  )
  SELECT jsonb_build_object('ride_id', n.id, 'pickup_name', n.pickup_name, 'destination_name', n.destination_name, 'departure_at', n.departure_at,
    'remaining_seats', private.ride_free_seats(n.id, 0, 1), 'pickup_walk_meters', round(n.m / 500) * 500, 'vehicle_type', v.vehicle_type, 'manufacturer', v.manufacturer, 'model', v.model,
    'driver', private.ride_public_person(n.rider_id))
  FROM near n JOIN public.ride_vehicles v ON v.id = n.vehicle_id
  WHERE private.ride_type_open(v.vehicle_type) AND NOT private.ride_blocked(auth.uid(), n.rider_id) AND private.ride_free_seats(n.id, 0, 1) > 0
    AND private.ride_driver_ready(n.rider_id, n.vehicle_id, (n.departure_at AT TIME ZONE 'Asia/Kolkata')::date)
  ORDER BY n.departure_at, n.id LIMIT 12;
$function$;

-- 6. Fraud assistance: the limit from the settings, never above ₹1,000 -----------------------
CREATE OR REPLACE FUNCTION public.decide_ride_fraud_claim(p_claim_id uuid, p_approve boolean, p_verified_paise integer, p_recovered_paise integer, p_approved_paise integer, p_reason_code text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_admin(); v_c public.ride_fraud_claims%ROWTYPE; v_max INTEGER := greatest(0, least((SELECT fraud_assistance_max_paise FROM public.ride_feature_flags WHERE id = 1), coalesce(p_verified_paise, 0) - coalesce(p_recovered_paise, 0)));
BEGIN
  SELECT * INTO v_c FROM public.ride_fraud_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Claim not found' USING ERRCODE = 'P0001'; END IF;
  IF v_c.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'INVALID_STATUS: This claim is already decided' USING ERRCODE = 'P0001'; END IF;
  IF v_admin IN (v_c.claimant_id, v_c.reported_id) THEN RAISE EXCEPTION 'FORBIDDEN: You cannot decide about your own claim' USING ERRCODE = 'P0001'; END IF;
  IF p_approve IS NULL OR length(trim(coalesce(p_reason, ''))) < 10 OR (NOT p_approve AND p_reason_code IS NULL) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Every decision needs a reason (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  IF p_approve THEN
    PERFORM private.require_ride_flag('fraud_assistance_enabled');
    IF p_verified_paise IS NULL OR p_recovered_paise IS NULL OR p_recovered_paise < 0 OR p_approved_paise IS NULL OR p_approved_paise < 1 OR p_approved_paise > v_max THEN
      RAISE EXCEPTION 'ABOVE_MAXIMUM: At most ₹% can be approved: the smaller of the limit in Settings and the checked loss that was not recovered', to_char(v_max / 100.0, 'FM999990.00') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.ride_fraud_claims SET status = CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END, verified_paise = p_verified_paise, recovered_paise = p_recovered_paise,
    approved_paise = CASE WHEN p_approve THEN p_approved_paise END, reason_code = CASE WHEN p_approve THEN NULL ELSE p_reason_code END, decision_reason = trim(p_reason), decided_by = v_admin, decided_at = now() WHERE id = p_claim_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'DECIDE_FRAUD_CLAIM', v_c.claim_reference,
    jsonb_build_object('approved', p_approve, 'verified_paise', p_verified_paise, 'recovered_paise', p_recovered_paise, 'approved_paise', p_approved_paise, 'reason_code', p_reason_code, 'reason', trim(p_reason)));
  PERFORM private.ride_notify(v_c.claimant_id, 'FRAUD_CLAIM', 'A decision about your request for assistance', 'Request ' || v_c.claim_reference || ' was decided. Open the Safety Centre to read it.', '/customer/ridemate/safety#complaints', 'claim:' || p_claim_id);
  RETURN jsonb_build_object('claim_id', p_claim_id, 'approved', p_approve);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_fraud_claims(p_status text DEFAULT NULL::text, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT to_jsonb(c) - 'decided_by' - 'paid_by' || jsonb_build_object('report_reference', s.report_reference, 'booking_reference', b.booking_reference, 'claimant', a.display_name, 'reported', z.display_name,
      'remaining_paise', greatest(0, c.verified_paise - c.recovered_paise), 'maximum_paise', greatest(0, least((SELECT f.fraud_assistance_max_paise FROM public.ride_feature_flags f WHERE f.id = 1), c.verified_paise - c.recovered_paise)), 'decided_by', w.full_name,
      'payment', (SELECT jsonb_build_object('state', p.state, 'amount_paise', p.amount_paise, 'refunded_paise', p.refunded_paise) FROM public.ride_payments p WHERE p.booking_id = c.booking_id),
      'evidence', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'mime_type', e.mime_type) ORDER BY e.created_at), '[]'::jsonb) FROM public.ride_report_evidence e WHERE e.report_id = c.report_id),
      'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('action', h.action, 'details', h.details, 'created_at', h.created_at) ORDER BY h.created_at), '[]'::jsonb) FROM public.ride_admin_audit h WHERE h.target = c.claim_reference))
    FROM public.ride_fraud_claims c JOIN public.ride_safety_reports s ON s.id = c.report_id JOIN public.ride_bookings b ON b.id = c.booking_id
    LEFT JOIN public.ride_members a ON a.user_id = c.claimant_id LEFT JOIN public.ride_members z ON z.user_id = c.reported_id LEFT JOIN public.profiles w ON w.id = c.decided_by
    WHERE p_status IS NULL OR c.status = p_status ORDER BY (c.status = 'SUBMITTED') DESC, c.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'is_super_admin', private.is_ride_super_admin(),
    'flags', (SELECT to_jsonb(f) - 'updated_by' FROM public.ride_feature_flags f WHERE id = 1),
    'regions', (SELECT coalesce(jsonb_agg(to_jsonb(g) - 'updated_by' ORDER BY g.state), '[]'::jsonb) FROM public.ride_regions g),
    'metrics', jsonb_build_object(
      'members', (SELECT count(*) FROM public.ride_members),
      'active_members', (SELECT count(*) FROM public.ride_members WHERE membership_status = 'active'),
      'published_rides', (SELECT count(*) FROM public.rides WHERE status = 'PUBLISHED' AND departure_at > now()),
      'rides_in_progress', (SELECT count(*) FROM public.rides WHERE status = 'IN_PROGRESS'),
      'completed_rides', (SELECT count(*) FROM public.rides WHERE status = 'COMPLETED'),
      'cancelled_rides', (SELECT count(*) FROM public.rides WHERE status = 'CANCELLED'),
      'bookings', (SELECT count(*) FROM public.ride_bookings),
      'open_requests', (SELECT count(*) FROM public.ride_passenger_requests WHERE status = 'OPEN' AND expires_at > now()),
      'bookings_30d', (SELECT count(*) FROM public.ride_bookings WHERE created_at > now() - interval '30 days'),
      'accepted_percent_30d', (SELECT round(100.0 * count(*) FILTER (WHERE b.status NOT IN ('REQUESTED', 'REJECTED', 'EXPIRED')) / nullif(count(*), 0))
        FROM public.ride_bookings b WHERE b.created_at > now() - interval '30 days' AND b.status <> 'REQUESTED'),
      'open_reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW'))
    ),
    'phone_pending', (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'display_name', m.display_name, 'phone', p.phone)), '[]'::jsonb)
      FROM (SELECT * FROM public.ride_members WHERE phone_verified_at IS NULL AND membership_status IN ('pending', 'active') ORDER BY created_at LIMIT 50) m
      JOIN public.profiles p ON p.id = m.user_id)
  );
END;
$function$;

-- 7. Paying before or after the ride -----------------------------------------------------
CREATE OR REPLACE FUNCTION private.price_ride_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = NEW.ride_id;
  SELECT payment_timing INTO NEW.payment_timing FROM public.ride_feature_flags WHERE id = 1;
  NEW.contribution_paise := 0; NEW.platform_fee_paise := 0; NEW.transaction_fee_paise := 0;
  IF v_r.contribution_paise > 0 THEN
    PERFORM private.require_ride_flag('payments_enabled');
    NEW.contribution_paise := greatest(100, floor(v_r.contribution_paise * NEW.seats * (NEW.to_fraction - NEW.from_fraction) / 100)::integer * 100);
    NEW.platform_fee_paise := round(NEW.contribution_paise * v_r.platform_fee_percent / 100)::integer;
    NEW.transaction_fee_paise := v_r.transaction_fee_paise;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.require_paid_before_start()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.ride_payments_on()
    AND EXISTS (SELECT 1 FROM public.ride_bookings WHERE id = NEW.booking_id AND contribution_paise > 0 AND payment_timing = 'before')
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.booking_id AND state = 'paid') THEN
    RAISE EXCEPTION 'PAYMENT_REQUIRED: Pay your share of the petrol and toll to get the start code' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_ride_payment(p_passenger_id UUID, p_booking_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_p public.ride_payments%ROWTYPE; v_fresh BOOLEAN := false;
BEGIN
  PERFORM private.require_ride_flag('payments_enabled');
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.passenger_id IS DISTINCT FROM p_passenger_id THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE booking_id = p_booking_id FOR UPDATE;
  IF v_p.id IS NOT NULL AND v_p.state NOT IN ('creating', 'ready') THEN
    RAISE EXCEPTION 'ALREADY_PAID: This ride is already paid' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.contribution_paise < 100 OR NOT (CASE v_b.payment_timing WHEN 'before' THEN v_b.status IN ('CONFIRMED', 'DRIVER_ARRIVED') ELSE v_b.status = 'COMPLETED' END) THEN
    RAISE EXCEPTION 'INVALID_STATUS: %', CASE v_b.payment_timing WHEN 'before' THEN 'This booking cannot be paid now' ELSE 'You can pay after the ride is completed' END USING ERRCODE = 'P0001';
  END IF;
  IF v_p.id IS NULL THEN
    INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise)
    SELECT v_b.id, v_b.passenger_id, r.rider_id, v_b.contribution_paise + v_b.platform_fee_paise + v_b.transaction_fee_paise,
      v_b.platform_fee_paise + v_b.transaction_fee_paise
    FROM public.rides r WHERE r.id = v_b.ride_id
    RETURNING * INTO v_p;
    v_fresh := true;
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'amount_paise', v_p.amount_paise, 'currency', v_p.currency, 'state', v_p.state,
    'gateway_order_id', v_p.gateway_order_id, 'booking_reference', v_b.booking_reference, 'fresh', v_fresh);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_ride_payment(p_order_id TEXT, p_payment_id TEXT, p_amount_paise BIGINT, p_currency TEXT, p_method TEXT, p_paid_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_p public.ride_payments%ROWTYPE; v_b public.ride_bookings%ROWTYPE; v_state TEXT; v_link TEXT;
BEGIN
  SELECT * INTO v_p FROM public.ride_payments WHERE gateway_order_id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = v_p.booking_id FOR UPDATE;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = v_p.id FOR UPDATE;
  IF p_amount_paise IS DISTINCT FROM v_p.amount_paise::bigint OR p_currency IS DISTINCT FROM v_p.currency
    OR coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]+$'
    OR (v_p.gateway_payment_id IS NOT NULL AND v_p.gateway_payment_id <> p_payment_id) THEN
    RAISE EXCEPTION 'PAYMENT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;
  IF v_p.gateway_payment_id IS NULL THEN
    -- A reviewer may have corrected the booking while the passenger was paying.
    v_state := private.ride_payment_state_for(v_b.status);
    v_link := '/customer/ridemate/bookings/' || v_b.id;
    UPDATE public.ride_payments SET state = v_state, gateway_payment_id = p_payment_id, method = left(p_method, 40),
      paid_at = coalesce(p_paid_at, now()), updated_at = now() WHERE id = v_p.id;
    IF v_state = 'refund_due' THEN
      PERFORM private.ride_notify(v_p.passenger_id, 'REFUND_DUE', 'Refund started', 'Booking ' || v_b.booking_reference || ' was already closed. YatraSetu will refund your payment.', v_link);
    ELSE
      PERFORM private.ride_notify(v_p.passenger_id, 'RIDE_PAID', 'Payment received', 'Your ride ' || v_b.booking_reference || ' is paid. Thank you.', v_link);
      PERFORM private.ride_notify(v_p.driver_id, 'RIDE_PAID', 'Passenger has paid',
        'The share for ' || v_b.booking_reference || ' is paid. ' || CASE v_state WHEN 'payout_due' THEN 'YatraSetu will send it to your UPI ID.' WHEN 'paid' THEN 'You receive it after the ride.' ELSE 'YatraSetu is checking the booking first.' END, v_link);
    END IF;
  END IF;
  RETURN jsonb_build_object('status', 'paid');
END;
$$;

CREATE OR REPLACE FUNCTION private.settle_ride_payment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state TEXT := private.ride_payment_state_for(NEW.status); v_passenger UUID;
BEGIN
  IF v_state = 'paid' THEN RETURN NULL; END IF;
  UPDATE public.ride_payments SET state = v_state, updated_at = now()
  WHERE booking_id = NEW.id AND state = 'paid' RETURNING passenger_id INTO v_passenger;
  IF v_passenger IS NOT NULL AND v_state = 'refund_due' THEN
    PERFORM private.ride_notify(v_passenger, 'REFUND_DUE', 'Refund started', 'YatraSetu will refund your payment for ' || NEW.booking_reference || '.');
  END IF;
  IF NEW.status = 'COMPLETED' AND NEW.payment_timing = 'after' AND NEW.contribution_paise > 0 AND private.ride_payments_on()
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id AND state NOT IN ('creating', 'ready')) THEN
    PERFORM private.ride_notify(NEW.passenger_id, 'PAYMENT_DUE', 'Pay for your ride',
      'The total for ' || NEW.booking_reference || ' is ' || private.rupees_text((NEW.contribution_paise + NEW.platform_fee_paise + NEW.transaction_fee_paise)::bigint) || '. Pay it on your booking page.',
      '/customer/ridemate/bookings/' || NEW.id, 'pay:' || NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_booking_payment(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object('share_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_on(), 'timing', b.payment_timing,
      'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0))
    || CASE WHEN b.passenger_id = auth.uid()
      THEN jsonb_build_object('amount_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise,
        'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'payout_utr', NULL)
      ELSE jsonb_build_object('amount_paise', b.contribution_paise, 'payout_utr', p.payout_utr) END
  FROM public.ride_bookings b LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  WHERE b.id = p_booking_id AND private.is_ride_booking_party(p_booking_id);
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_contributions(p_ride_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_object_agg(r.id, jsonb_build_object('share_paise', r.contribution_paise,
      'fee_paise', ceil(r.contribution_paise * r.platform_fee_percent / 100)::integer, 'transaction_paise', r.transaction_fee_paise,
      'timing', (SELECT f.payment_timing FROM public.ride_feature_flags f WHERE f.id = 1))), '{}'::jsonb)
  FROM public.rides r
  WHERE r.id = ANY (p_ride_ids[1:50]) AND r.contribution_paise > 0
    AND (r.rider_id = auth.uid() OR (r.status = 'PUBLISHED' AND private.ride_access_allowed() AND NOT private.ride_blocked(auth.uid(), r.rider_id)));
$function$;

-- 8. The payment texts changed with it, so members confirm the new version ------------------
ALTER TABLE public.ride_feature_flags ALTER COLUMN policy_version SET DEFAULT '2026-12-31-draft-2';
UPDATE public.ride_feature_flags SET policy_version = '2026-12-31-draft-2' WHERE id = 1;
