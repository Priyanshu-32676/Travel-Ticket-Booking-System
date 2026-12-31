-- RideMate payments: one direct ON/OFF switch, and a separate choice between Sandbox and Live.
--   Sandbox: Razorpay's test keys, only for testers that a Super Admin has chosen. No approval needed, no real money.
--   Live: real money for everyone. Needs the State licence or written legal opinion, and Razorpay's written approval.
-- Switches nothing on or off, records no approval and deletes nothing. Ticket payments are not touched.

ALTER TABLE public.ride_feature_flags ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'test' CHECK (payment_mode IN ('test', 'live'));
GRANT SELECT (payment_mode) ON public.ride_feature_flags TO authenticated;

-- A ride with a price, and its payments, stay in the mode in which the ride was published.
ALTER TABLE public.rides ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'live' CHECK (payment_mode IN ('test', 'live'));
ALTER TABLE public.ride_payments ADD COLUMN mode TEXT NOT NULL DEFAULT 'live' CHECK (mode IN ('test', 'live'));

CREATE TABLE public.ride_payment_testers (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  added_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.ride_payment_testers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_payment_testers FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.ride_payments_open(p_user UUID, p_mode TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT f.payments_enabled AND NOT f.maintenance_mode AND CASE p_mode WHEN 'live' THEN f.payment_mode = 'live'
    ELSE EXISTS (SELECT 1 FROM public.ride_payment_testers t WHERE t.user_id = p_user) END FROM public.ride_feature_flags f WHERE f.id = 1), false);
$$;
CREATE FUNCTION private.require_ride_payments(p_user UUID, p_mode TEXT)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.ride_payments_open(p_user, p_mode) THEN RETURN; END IF;
  IF p_mode = 'test' AND EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND payments_enabled AND NOT maintenance_mode) THEN
    RAISE EXCEPTION 'TEST_RIDE: This is a payment test. Only testers can use it' USING ERRCODE = 'P0001';
  END IF;
  RAISE EXCEPTION 'FEATURE_DISABLED: This RideMate feature is not available yet' USING ERRCODE = 'P0001';
END;
$$;
-- A test ride with a price is not shown to people who could not book it.
CREATE FUNCTION private.ride_price_visible(p_mode TEXT, p_paise INTEGER, p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_paise = 0 OR p_mode = 'live' OR EXISTS (SELECT 1 FROM public.ride_payment_testers WHERE user_id = p_user);
$$;
REVOKE ALL ON FUNCTION private.ride_payments_open(UUID, TEXT), private.require_ride_payments(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.ride_price_visible(TEXT, INTEGER, UUID) FROM PUBLIC, anon, authenticated;

-- 1. Settings, for a Super Admin only -------------------------------------------------------
CREATE FUNCTION public.set_ride_payment_mode(p_mode TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old TEXT; v_missing TEXT[];
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('test', 'live') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose Sandbox or Live' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  SELECT payment_mode INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  IF p_mode = 'live' THEN
    v_missing := private.ride_compliance_missing('payments_enabled');
    IF v_missing <> '{}' THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: Live payments need this on record first: %', array_to_string(v_missing, ', ') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.ride_feature_flags SET payment_mode = p_mode, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_PAYMENT_MODE', 'payment_mode', jsonb_build_object('from', v_old, 'to', p_mode, 'note', trim(p_note)));
  RETURN jsonb_build_object('payment_mode', p_mode);
END;
$$;

CREATE FUNCTION public.set_ride_payment_tester(p_email TEXT, p_on BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_user UUID;
BEGIN
  SELECT u.id INTO v_user FROM auth.users u JOIN public.ride_members m ON m.user_id = u.id WHERE lower(u.email) = lower(trim(p_email));
  IF v_user IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: No RideMate member has this e-mail address' USING ERRCODE = 'P0001'; END IF;
  IF p_on THEN INSERT INTO public.ride_payment_testers (user_id, added_by) VALUES (v_user, v_admin) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.ride_payment_testers WHERE user_id = v_user; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_PAYMENT_TESTER', v_user::text, jsonb_build_object('enabled', coalesce(p_on, false)));
  RETURN jsonb_build_object('user_id', v_user, 'enabled', coalesce(p_on, false));
END;
$$;

CREATE FUNCTION public.get_ride_payment_testers()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', t.user_id, 'name', m.display_name, 'email', u.email) ORDER BY t.created_at), '[]'::jsonb)
    FROM public.ride_payment_testers t JOIN auth.users u ON u.id = t.user_id LEFT JOIN public.ride_members m ON m.user_id = t.user_id);
END;
$$;

-- May the signed-in member ask for a share now?
CREATE FUNCTION public.can_ask_ride_contribution()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND private.ride_payments_open(auth.uid(), (SELECT payment_mode FROM public.ride_feature_flags WHERE id = 1));
$$;
REVOKE ALL ON FUNCTION public.set_ride_payment_mode(TEXT, TEXT), public.set_ride_payment_tester(TEXT, BOOLEAN), public.get_ride_payment_testers(), public.can_ask_ride_contribution() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ride_payment_mode(TEXT, TEXT), public.set_ride_payment_tester(TEXT, BOOLEAN), public.get_ride_payment_testers(), public.can_ask_ride_contribution() TO authenticated;

-- The switch itself has no lock in Sandbox.
CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag text, p_enabled boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  IF p_enabled AND NOT (p_flag = 'payments_enabled' AND (SELECT payment_mode = 'test' FROM public.ride_feature_flags WHERE id = 1)) THEN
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
$function$;

-- When a document is taken back, live payments stop and the mode goes back to Sandbox.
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
      IF v_flag = 'payments_enabled' AND (SELECT payment_mode = 'test' FROM public.ride_feature_flags WHERE id = 1) THEN CONTINUE; END IF;
      IF v_on AND private.ride_compliance_missing(v_flag) <> '{}' THEN
        PERFORM public.set_ride_feature_flag(v_flag, false, 'Switched off: ' || p_key || ' is no longer documented');
        v_off := v_off || v_flag;
      END IF;
    END LOOP;
    IF private.ride_compliance_missing('payments_enabled') <> '{}' AND (SELECT payment_mode = 'live' FROM public.ride_feature_flags WHERE id = 1) THEN
      PERFORM public.set_ride_payment_mode('test', 'Back to Sandbox: ' || p_key || ' is no longer documented');
    END IF;
  END IF;
  RETURN jsonb_build_object('key', p_key, 'documented', p_documented, 'switched_off', to_jsonb(v_off));
END;
$function$;

-- 2. Prices, bookings and payments ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_ride_contribution(p_ride_id uuid, p_paise integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_r public.rides%ROWTYPE; v_cap INTEGER; v_mode TEXT := (SELECT payment_mode FROM public.ride_feature_flags WHERE id = 1);
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  -- Passengers see the amount before they book, so it cannot change after publishing.
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS: The contribution can be changed only before publishing' USING ERRCODE = 'P0001'; END IF;
  IF p_paise IS NULL OR p_paise < 0 OR p_paise % 100 <> 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter a whole rupee amount' USING ERRCODE = 'P0001';
  END IF;
  v_cap := private.ride_contribution_cap(p_ride_id, v_r.seats_offered);
  IF p_paise > 0 THEN
    PERFORM private.require_ride_payments(auth.uid(), v_mode);
    IF v_cap IS NULL THEN RAISE EXCEPTION 'ROUTE_REQUIRED: Calculate the road route first' USING ERRCODE = 'P0001'; END IF;
    IF p_paise > v_cap THEN
      RAISE EXCEPTION 'CONTRIBUTION_TOO_HIGH: The contribution can be at most ₹% per seat for this trip', v_cap / 100 USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ride_payout_accounts WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'PAYOUT_REQUIRED: Add the UPI ID where you want to receive contributions' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.rides SET contribution_paise = p_paise, payment_mode = v_mode, updated_at = now() WHERE id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'contribution_paise', p_paise, 'max_paise', v_cap);
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_ride_contribution()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_cap INTEGER;
BEGIN
  IF OLD.status = 'DRAFT' THEN
    SELECT payment_mode INTO STRICT NEW.payment_mode FROM public.ride_feature_flags WHERE id = 1;
    PERFORM private.require_ride_payments(NEW.rider_id, NEW.payment_mode);
    SELECT CASE WHEN private.is_two_wheeler(v.vehicle_type) THEN f.two_wheeler_fee_percent ELSE f.car_fee_percent END, f.transaction_fee_paise
      INTO STRICT NEW.platform_fee_percent, NEW.transaction_fee_paise
      FROM public.ride_vehicles v, public.ride_feature_flags f WHERE v.id = NEW.vehicle_id AND f.id = 1;
  ELSIF NEW.seats_offered <= OLD.seats_offered THEN
    -- The rate may have been lowered since publishing. That must not block other edits.
    RETURN NEW;
  END IF;
  v_cap := private.ride_contribution_cap(NEW.id, NEW.seats_offered);
  IF v_cap IS NULL OR NEW.contribution_paise > v_cap THEN
    RAISE EXCEPTION 'CONTRIBUTION_TOO_HIGH: The contribution can be at most ₹% per seat for this trip', coalesce(v_cap, 0) / 100 USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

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
    PERFORM private.require_ride_payments(NEW.passenger_id, v_r.payment_mode);
    NEW.contribution_paise := greatest(100, floor(v_r.contribution_paise * NEW.seats * (NEW.to_fraction - NEW.from_fraction) / 100)::integer * 100);
    NEW.platform_fee_paise := round(NEW.contribution_paise * v_r.platform_fee_percent / 100)::integer;
    NEW.transaction_fee_paise := v_r.transaction_fee_paise;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.require_paid_before_start()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = NEW.booking_id AND b.contribution_paise > 0 AND b.payment_timing = 'before'
      AND private.ride_payments_open(b.passenger_id, r.payment_mode))
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.booking_id AND state = 'paid') THEN
    RAISE EXCEPTION 'PAYMENT_REQUIRED: Pay your share of the petrol and toll to get the start code' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reserve_ride_payment(p_passenger_id uuid, p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_mode TEXT; v_b public.ride_bookings%ROWTYPE; v_p public.ride_payments%ROWTYPE; v_fresh BOOLEAN := false;
BEGIN
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_b.passenger_id IS DISTINCT FROM p_passenger_id THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT payment_mode INTO v_mode FROM public.rides WHERE id = v_b.ride_id;
  PERFORM private.require_ride_payments(p_passenger_id, v_mode);
  SELECT * INTO v_p FROM public.ride_payments WHERE booking_id = p_booking_id FOR UPDATE;
  IF v_p.id IS NOT NULL AND v_p.state NOT IN ('creating', 'ready') THEN
    RAISE EXCEPTION 'ALREADY_PAID: This ride is already paid' USING ERRCODE = 'P0001';
  END IF;
  IF v_b.contribution_paise < 100 OR NOT (CASE v_b.payment_timing WHEN 'before' THEN v_b.status IN ('CONFIRMED', 'DRIVER_ARRIVED') ELSE v_b.status = 'COMPLETED' END) THEN
    RAISE EXCEPTION 'INVALID_STATUS: %', CASE v_b.payment_timing WHEN 'before' THEN 'This booking cannot be paid now' ELSE 'You can pay after the ride is completed' END USING ERRCODE = 'P0001';
  END IF;
  IF v_p.id IS NULL THEN
    INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise, mode)
    SELECT v_b.id, v_b.passenger_id, r.rider_id, v_b.contribution_paise + v_b.platform_fee_paise + v_b.transaction_fee_paise,
      v_b.platform_fee_paise + v_b.transaction_fee_paise, v_mode
    FROM public.rides r WHERE r.id = v_b.ride_id
    RETURNING * INTO v_p;
    v_fresh := true;
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'amount_paise', v_p.amount_paise, 'currency', v_p.currency, 'state', v_p.state,
    'gateway_order_id', v_p.gateway_order_id, 'booking_reference', v_b.booking_reference, 'fresh', v_fresh, 'mode', v_p.mode);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_booking_payment(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object('share_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_open(b.passenger_id, r.payment_mode), 'test', b.contribution_paise > 0 AND r.payment_mode = 'test', 'timing', b.payment_timing,
      'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0))
    || CASE WHEN b.passenger_id = auth.uid()
      THEN jsonb_build_object('amount_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise,
        'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'payout_utr', NULL)
      ELSE jsonb_build_object('amount_paise', b.contribution_paise, 'payout_utr', p.payout_utr) END
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_payments p ON p.booking_id = b.id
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
      'test', r.payment_mode = 'test', 'timing', (SELECT f.payment_timing FROM public.ride_feature_flags f WHERE f.id = 1))), '{}'::jsonb)
  FROM public.rides r
  WHERE r.id = ANY (p_ride_ids[1:50]) AND r.contribution_paise > 0
    AND (r.rider_id = auth.uid() OR (r.status = 'PUBLISHED' AND private.ride_access_allowed() AND NOT private.ride_blocked(auth.uid(), r.rider_id)));
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_payments(p_state text DEFAULT NULL::text, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', p.id, 'state', p.state, 'test', p.mode = 'test', 'amount_paise', p.amount_paise, 'fee_paise', p.fee_paise, 'refunded_paise', p.refunded_paise,
      'payable_paise', private.ride_payable_paise(p), 'gateway_payment_id', p.gateway_payment_id, 'paid_at', p.paid_at,
      'booking_reference', b.booking_reference, 'booking_status', b.status, 'status_reason', b.status_reason, 'departure_at', r.departure_at,
      'passenger', pm.display_name, 'driver', dm.display_name, 'driver_phone', dp.phone,
      'payout_name', a.account_name, 'payout_upi', coalesce(p.payout_upi, a.upi_id), 'payout_utr', p.payout_utr, 'payout_at', p.payout_at)
    FROM public.ride_payments p JOIN public.ride_bookings b ON b.id = p.booking_id JOIN public.rides r ON r.id = b.ride_id
    LEFT JOIN public.ride_members pm ON pm.user_id = p.passenger_id LEFT JOIN public.ride_members dm ON dm.user_id = p.driver_id
    LEFT JOIN public.profiles dp ON dp.id = p.driver_id LEFT JOIN public.ride_payout_accounts a ON a.user_id = p.driver_id
    WHERE CASE WHEN p_state IS NULL THEN p.state IN ('on_hold', 'payout_due', 'refund_due') ELSE p.state = p_state END
    ORDER BY p.created_at, p.id LIMIT 30 OFFSET greatest(0, p_offset);
END;
$function$;

CREATE OR REPLACE FUNCTION private.settle_ride_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_state TEXT := private.ride_payment_state_for(NEW.status); v_passenger UUID;
BEGIN
  IF v_state = 'paid' THEN RETURN NULL; END IF;
  UPDATE public.ride_payments SET state = v_state, updated_at = now()
  WHERE booking_id = NEW.id AND state = 'paid' RETURNING passenger_id INTO v_passenger;
  IF v_passenger IS NOT NULL AND v_state = 'refund_due' THEN
    PERFORM private.ride_notify(v_passenger, 'REFUND_DUE', 'Refund started', 'YatraSetu will refund your payment for ' || NEW.booking_reference || '.');
  END IF;
  IF NEW.status = 'COMPLETED' AND NEW.payment_timing = 'after' AND NEW.contribution_paise > 0 AND private.ride_payments_open(NEW.passenger_id, (SELECT payment_mode FROM public.rides WHERE id = NEW.ride_id))
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id AND state NOT IN ('creating', 'ready')) THEN
    PERFORM private.ride_notify(NEW.passenger_id, 'PAYMENT_DUE', 'Pay for your ride',
      'The total for ' || NEW.booking_reference || ' is ' || private.rupees_text((NEW.contribution_paise + NEW.platform_fee_paise + NEW.transaction_fee_paise)::bigint) || '. Pay it on your booking page.',
      '/customer/ridemate/bookings/' || NEW.id, 'pay:' || NEW.id);
  END IF;
  RETURN NULL;
END;
$function$;

DROP FUNCTION private.ride_payments_on();

-- 3. Test rides stay between testers ---------------------------------------------------------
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
      AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_price_visible(r.payment_mode, r.contribution_paise, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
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
    WHERE private.ride_access_allowed() AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_price_visible(r.payment_mode, r.contribution_paise, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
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
