-- Automatic cost sharing: distance, mileage and fuel price give the running cost. The driver chooses an amount near the
-- average share. After the ride the share is worked out again from the people who really travelled. It can only go down.
-- Toll is not part of any amount here. Adds columns and functions, deletes nothing and switches nothing on or off.
-- No fuel price is entered: until a Super Admin does that, the existing limit per km is used.

ALTER TABLE public.ride_feature_flags
  ADD COLUMN fuel_prices JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(fuel_prices) = 'object'),
  ADD COLUMN mileage_limits JSONB NOT NULL DEFAULT '{"car": [6, 40], "two_wheeler": [20, 100], "electric_car": [3, 15], "electric_two_wheeler": [10, 80]}',
  ADD COLUMN share_below_percent INTEGER NOT NULL DEFAULT 15 CHECK (share_below_percent BETWEEN 0 AND 100),
  ADD COLUMN share_above_percent INTEGER NOT NULL DEFAULT 15 CHECK (share_above_percent BETWEEN 0 AND 50),
  ADD COLUMN scooter_fee_percent NUMERIC(4,1) NOT NULL DEFAULT 8 CHECK (scooter_fee_percent BETWEEN 0 AND 100),
  ADD COLUMN fee_tax_percent NUMERIC(4,1) NOT NULL DEFAULT 0 CHECK (fee_tax_percent BETWEEN 0 AND 50);
UPDATE public.ride_feature_flags SET scooter_fee_percent = two_wheeler_fee_percent;
ALTER TABLE public.ride_vehicles ADD COLUMN mileage NUMERIC(5,1) CHECK (mileage > 0);
ALTER TABLE public.rides ADD COLUMN fare JSONB, ADD COLUMN fee_tax_percent NUMERIC(4,1) NOT NULL DEFAULT 0;
ALTER TABLE public.ride_bookings ADD COLUMN fare JSONB, ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0);
ALTER TABLE public.ride_payments ADD COLUMN tax_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  ADD COLUMN gateway_fee_paise INTEGER CHECK (gateway_fee_paise >= 0);
COMMENT ON COLUMN public.ride_vehicles.mileage IS 'km per litre, per kg (CNG) or per kWh (electric), as the owner entered it';
COMMENT ON COLUMN public.ride_payments.fee_paise IS 'Everything YatraSetu keeps: percentage fee, transaction fee and tax_paise';
COMMENT ON COLUMN public.ride_payments.gateway_fee_paise IS 'The charge of Razorpay with its tax, as Razorpay reported it';

-- The Genuine Cost-Sharing Policy explains the calculation, so members confirm the new version.
ALTER TABLE public.ride_feature_flags ALTER COLUMN policy_version SET DEFAULT '2026-12-31-draft-3';
UPDATE public.ride_feature_flags SET policy_version = '2026-12-31-draft-3' WHERE id = 1;

-- What the vehicle runs on -----------------------------------------------------------------------------------------------
CREATE FUNCTION private.ride_energy(p_type TEXT, p_fuel TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_type LIKE 'electric%' OR p_fuel ILIKE 'electric%' THEN 'electric' WHEN p_fuel ILIKE 'diesel%' THEN 'diesel' WHEN p_fuel ILIKE 'cng%' THEN 'cng' ELSE 'petrol' END;
$$;

CREATE FUNCTION private.check_ride_mileage(p_type TEXT, p_fuel TEXT, p_mileage NUMERIC) RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB;
BEGIN
  IF p_mileage IS NULL THEN RETURN; END IF;
  SELECT f.mileage_limits->(CASE WHEN private.ride_energy(p_type, p_fuel) = 'electric' THEN 'electric_' ELSE '' END || CASE WHEN private.is_two_wheeler(p_type) THEN 'two_wheeler' ELSE 'car' END)
    INTO v FROM public.ride_feature_flags f WHERE f.id = 1;
  IF p_mileage NOT BETWEEN (v->>0)::numeric AND (v->>1)::numeric THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Check the mileage. For this vehicle it is between % and % km', v->>0, v->>1 USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE FUNCTION public.set_ride_vehicle_mileage(p_vehicle_id UUID, p_mileage NUMERIC) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_v public.ride_vehicles%ROWTYPE;
BEGIN
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = auth.uid() AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Vehicle not found' USING ERRCODE = 'P0001'; END IF;
  IF p_mileage IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the mileage' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.check_ride_mileage(v_v.vehicle_type, v_v.fuel_type, p_mileage);
  UPDATE public.ride_vehicles SET mileage = p_mileage, updated_at = now() WHERE id = p_vehicle_id;
  IF v_v.mileage IS DISTINCT FROM round(p_mileage, 1) THEN
    PERFORM private.ride_audit(auth.uid(), 'SET_MILEAGE', 'ride_vehicles', p_vehicle_id, 'mileage', v_v.mileage::text, round(p_mileage, 1)::text, NULL);
  END IF;
  RETURN jsonb_build_object('vehicle_id', p_vehicle_id, 'mileage', round(p_mileage, 1));
END;
$$;

-- The calculation, in one place. All amounts are whole paise, amounts for people are whole rupees, rounded in their favour.
CREATE FUNCTION private.ride_fare_for(p_meters NUMERIC, p_type TEXT, p_fuel TEXT, p_mileage NUMERIC, p_occupants INTEGER, p_seats INTEGER, p_states TEXT[], p_cost INTEGER DEFAULT NULL)
 RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_f public.ride_feature_flags%ROWTYPE; v_energy TEXT := private.ride_energy(p_type, p_fuel); v_price INTEGER; v_limit INTEGER; v_fuel INTEGER; v_cost INTEGER := p_cost;
  v_each NUMERIC; v_total NUMERIC; v_average NUMERIC; v_max INTEGER; v_min INTEGER;
BEGIN
  IF p_meters IS NULL OR p_occupants < 1 OR p_seats < 1 THEN RETURN NULL; END IF;
  SELECT * INTO v_f FROM public.ride_feature_flags WHERE id = 1;
  v_price := (v_f.fuel_prices->v_energy->>'paise')::integer;
  v_limit := round(p_meters / 1000 * CASE WHEN private.is_two_wheeler(p_type) THEN v_f.two_wheeler_paise_per_km ELSE v_f.car_paise_per_km END);
  v_fuel := round(p_meters / 1000 / p_mileage * v_price);
  IF v_cost IS NULL THEN
    IF v_price IS NOT NULL AND p_mileage IS NULL THEN
      RETURN jsonb_build_object('needs_mileage', true, 'distance_meters', round(p_meters), 'energy', v_energy, 'price_paise', v_price, 'price_at', v_f.fuel_prices->v_energy->'at');
    END IF;
    v_cost := least(v_fuel, v_limit); -- the limit per km also stops a claim that is too high
  END IF;
  SELECT coalesce(min(s.max_passenger_percent), 100), coalesce(min(s.max_total_percent), 100) INTO v_each, v_total FROM public.ride_regions s WHERE s.state = ANY (p_states);
  v_average := v_cost::numeric / (p_occupants + p_seats);
  v_max := floor(least(v_average * (100 + v_f.share_above_percent) / 100, v_cost::numeric / (p_occupants + 1), v_cost * v_each / 100, v_cost * v_total / 100 / p_seats) / 100) * 100;
  v_min := least(v_max, greatest(100, ceil(v_average * (100 - v_f.share_below_percent) / 10000) * 100));
  RETURN jsonb_build_object('distance_meters', round(p_meters), 'energy', v_energy, 'mileage', p_mileage, 'price_paise', v_price, 'price_at', v_f.fuel_prices->v_energy->'at',
    'basis', CASE WHEN v_fuel IS NULL THEN 'rate' WHEN v_fuel > v_limit THEN 'limit' ELSE 'fuel' END, 'cost_paise', v_cost, 'occupants', p_occupants, 'seats', p_seats,
    'average_paise', greatest(v_min, least(v_max, round(v_average / 100) * 100))::integer, 'min_paise', v_min, 'max_paise', v_max);
END;
$$;

-- A published ride keeps the cost it was published with.
CREATE FUNCTION private.ride_fare(p_ride_id UUID, p_seats INTEGER) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.ride_fare_for(least(r.route_distance_meters, extensions.ST_Distance(r.pickup_point, r.destination_point) * 1.6 + 5000)::numeric, v.vehicle_type, v.fuel_type, v.mileage,
    r.existing_occupants, p_seats, ARRAY[r.pickup_state, r.destination_state], CASE WHEN r.status <> 'DRAFT' THEN (r.fare->>'cost_paise')::integer END)
  FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id WHERE r.id = p_ride_id;
$$;
DROP FUNCTION private.ride_contribution_cap(UUID, INTEGER);

CREATE FUNCTION private.ride_fee_percent(p_type TEXT) RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN p_type IN ('scooter', 'electric_scooter') THEN f.scooter_fee_percent WHEN private.is_two_wheeler(p_type) THEN f.two_wheeler_fee_percent ELSE f.car_fee_percent END FROM public.ride_feature_flags f WHERE f.id = 1;
$$;

-- What the offer page shows before the ride is saved. Saving and publishing calculate it again from the stored route.
CREATE FUNCTION public.preview_ride_fare(p_vehicle_id UUID, p_meters INTEGER, p_occupants INTEGER, p_seats INTEGER, p_states TEXT[] DEFAULT '{}') RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.ride_fare_for(least(p_meters, 5000000), v.vehicle_type, v.fuel_type, v.mileage, p_occupants, p_seats, ARRAY(SELECT lower(trim(s)) FROM unnest(p_states[1:4]) s))
    || jsonb_build_object('fee_percent', private.ride_fee_percent(v.vehicle_type), 'transaction_paise', f.transaction_fee_paise, 'tax_percent', f.fee_tax_percent, 'timing', f.payment_timing)
  FROM public.ride_vehicles v, public.ride_feature_flags f WHERE v.id = p_vehicle_id AND v.owner_id = auth.uid() AND f.id = 1 AND p_meters > 0;
$$;

CREATE FUNCTION private.check_ride_share(p_fare JSONB, p_paise INTEGER) RETURNS VOID LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
BEGIN
  IF p_fare IS NULL THEN RAISE EXCEPTION 'ROUTE_REQUIRED: Calculate the road route first' USING ERRCODE = 'P0001'; END IF;
  IF p_fare ? 'needs_mileage' THEN RAISE EXCEPTION 'MILEAGE_REQUIRED: Add the mileage of your vehicle first' USING ERRCODE = 'P0001'; END IF;
  IF p_paise > (p_fare->>'max_paise')::integer THEN
    RAISE EXCEPTION 'CONTRIBUTION_TOO_HIGH: The contribution can be at most ₹% per seat for this trip', (p_fare->>'max_paise')::integer / 100 USING ERRCODE = 'P0001';
  END IF;
  IF p_paise < (p_fare->>'min_paise')::integer THEN
    RAISE EXCEPTION 'CONTRIBUTION_TOO_LOW: The contribution is at least ₹% per seat for this trip, or free', (p_fare->>'min_paise')::integer / 100 USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_ride_contribution(p_ride_id uuid, p_paise integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_r public.rides%ROWTYPE; v_fare JSONB; v_mode TEXT := (SELECT payment_mode FROM public.ride_feature_flags WHERE id = 1);
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  -- Passengers see the amount before they book, so it cannot change after publishing.
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS: The contribution can be changed only before publishing' USING ERRCODE = 'P0001'; END IF;
  IF p_paise IS NULL OR p_paise < 0 OR p_paise % 100 <> 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter a whole rupee amount' USING ERRCODE = 'P0001';
  END IF;
  v_fare := private.ride_fare(p_ride_id, v_r.seats_offered);
  IF p_paise > 0 THEN
    PERFORM private.require_ride_payments(auth.uid(), v_mode);
    PERFORM private.check_ride_share(v_fare, p_paise);
    IF NOT EXISTS (SELECT 1 FROM public.ride_payout_accounts WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'PAYOUT_REQUIRED: Add the UPI ID where you want to receive contributions' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.rides SET contribution_paise = p_paise, payment_mode = v_mode, updated_at = now() WHERE id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'contribution_paise', p_paise, 'min_paise', v_fare->'min_paise', 'max_paise', v_fare->'max_paise');
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_ride_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_fare JSONB := private.ride_fare(NEW.id, NEW.seats_offered);
BEGIN
  IF OLD.status = 'DRAFT' THEN
    SELECT payment_mode INTO STRICT NEW.payment_mode FROM public.ride_feature_flags WHERE id = 1;
    PERFORM private.require_ride_payments(NEW.rider_id, NEW.payment_mode);
    PERFORM private.check_ride_share(v_fare, NEW.contribution_paise);
    SELECT private.ride_fee_percent(v.vehicle_type), f.transaction_fee_paise, f.fee_tax_percent INTO STRICT NEW.platform_fee_percent, NEW.transaction_fee_paise, NEW.fee_tax_percent
      FROM public.ride_vehicles v, public.ride_feature_flags f WHERE v.id = NEW.vehicle_id AND f.id = 1;
    NEW.fare := v_fare;
  ELSIF NEW.seats_offered > OLD.seats_offered THEN
    -- More seats make the average share smaller. The cost itself stays as published.
    IF NEW.contribution_paise > coalesce((v_fare->>'max_paise')::integer, 0) THEN PERFORM private.check_ride_share(v_fare, NEW.contribution_paise); END IF;
    NEW.fare := v_fare || jsonb_build_object('basis', coalesce(OLD.fare->'basis', v_fare->'basis'), 'mileage', OLD.fare->'mileage', 'price_paise', OLD.fare->'price_paise', 'price_at', OLD.fare->'price_at');
  END IF;
  RETURN NEW;
END;
$function$;

-- The fees on a share: percentage, fixed amount and the tax on both.
CREATE FUNCTION private.ride_fees(p_share INTEGER, p_percent NUMERIC, p_fixed INTEGER, p_tax NUMERIC, OUT platform INTEGER, OUT fixed INTEGER, OUT tax INTEGER) LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT round(p_share * p_percent / 100)::integer, p_fixed, round((round(p_share * p_percent / 100) + p_fixed) * p_tax / 100)::integer;
$$;

CREATE OR REPLACE FUNCTION private.price_ride_booking() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_r public.rides%ROWTYPE; v_seat INTEGER;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = NEW.ride_id;
  SELECT payment_timing INTO NEW.payment_timing FROM public.ride_feature_flags WHERE id = 1;
  NEW.contribution_paise := 0; NEW.platform_fee_paise := 0; NEW.transaction_fee_paise := 0; NEW.tax_paise := 0; NEW.fare := NULL;
  IF v_r.contribution_paise > 0 THEN
    PERFORM private.require_ride_payments(NEW.passenger_id, v_r.payment_mode);
    v_seat := v_r.contribution_paise;
    -- Paid before the ride, nothing can be corrected later. So nobody pays more than the share in a full vehicle.
    IF NEW.payment_timing = 'before' AND v_r.fare IS NOT NULL THEN
      v_seat := least(v_seat, floor((v_r.fare->>'cost_paise')::numeric / (v_r.existing_occupants + v_r.seats_offered) / 100)::integer * 100);
    END IF;
    NEW.contribution_paise := greatest(100, floor(v_seat * NEW.seats * (NEW.to_fraction - NEW.from_fraction) / 100)::integer * 100);
    SELECT platform, fixed, tax INTO NEW.platform_fee_paise, NEW.transaction_fee_paise, NEW.tax_paise FROM private.ride_fees(NEW.contribution_paise, v_r.platform_fee_percent, v_r.transaction_fee_paise, v_r.fee_tax_percent);
    NEW.fare := jsonb_build_object('seat_paise', v_seat, 'agreed_paise', NEW.contribution_paise, 'agreed_total_paise', NEW.contribution_paise + NEW.platform_fee_paise + NEW.transaction_fee_paise + NEW.tax_paise,
      'cost_paise', v_r.fare->'cost_paise', 'fee_percent', v_r.platform_fee_percent, 'tax_percent', v_r.fee_tax_percent);
  END IF;
  RETURN NEW;
END;
$function$;

-- The share of one booking among the people on board: each part of the route is divided by everyone who travels on it.
-- Seats that are still confirmed count too, so that no part of the cost is collected twice.
CREATE FUNCTION private.ride_share_now(p_b public.ride_bookings) RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH aboard AS (SELECT b.from_fraction AS f, b.to_fraction AS t, b.seats FROM public.ride_bookings b WHERE b.ride_id = p_b.ride_id AND (b.id = p_b.id OR b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'COMPLETED'))),
  cuts AS (SELECT DISTINCT x FROM (SELECT f AS x FROM aboard UNION SELECT t FROM aboard) c WHERE x BETWEEN p_b.from_fraction AND p_b.to_fraction),
  parts AS (SELECT x AS a, lead(x) OVER (ORDER BY x) AS b FROM cuts)
  -- Rides published before this calculation existed have no stored cost: no rows, so NULL, and the agreed amount stays.
  SELECT CASE WHEN count(*) > 0 THEN greatest(100, floor(sum((p.b - p.a)::numeric * (r.fare->>'cost_paise')::numeric / (r.existing_occupants + (SELECT sum(o.seats) FROM aboard o WHERE o.f <= p.a AND o.t >= p.b))) * p_b.seats / 100) * 100)::integer END
  FROM parts p, public.rides r WHERE p.b IS NOT NULL AND r.id = p_b.ride_id AND r.fare ? 'cost_paise';
$$;

-- The ride is over: the final amount. Never more than the passenger agreed to, and never changed once a payment was started.
CREATE FUNCTION private.finish_ride_fare() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE; v_now INTEGER := private.ride_share_now(NEW);
BEGIN
  IF v_now IS NULL OR NOT coalesce(NEW.fare ? 'agreed_paise', false) OR EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id) THEN RETURN NEW; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = NEW.ride_id;
  NEW.contribution_paise := least((NEW.fare->>'agreed_paise')::integer, v_now);
  SELECT platform, fixed, tax INTO NEW.platform_fee_paise, NEW.transaction_fee_paise, NEW.tax_paise FROM private.ride_fees(NEW.contribution_paise, v_r.platform_fee_percent, v_r.transaction_fee_paise, v_r.fee_tax_percent);
  NEW.fare := NEW.fare || jsonb_build_object('shared_paise', v_now, 'final_paise', NEW.contribution_paise, 'final_at', now());
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_booking_final BEFORE UPDATE OF status ON public.ride_bookings FOR EACH ROW
  WHEN (NEW.status = 'COMPLETED' AND OLD.status IS DISTINCT FROM 'COMPLETED' AND NEW.payment_timing = 'after' AND NEW.contribution_paise > 0) EXECUTE FUNCTION private.finish_ride_fare();

CREATE FUNCTION private.ride_disputed(p_booking_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_safety_reports WHERE booking_id = p_booking_id AND category = 'dispute' AND status IN ('OPEN', 'IN_REVIEW'));
$$;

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
  IF private.ride_disputed(p_booking_id) THEN RAISE EXCEPTION 'DISPUTED: We are checking this booking. You can pay when that is decided' USING ERRCODE = 'P0001'; END IF;
  IF v_p.id IS NULL THEN
    INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise, tax_paise, mode)
    SELECT v_b.id, v_b.passenger_id, r.rider_id, v_b.contribution_paise + v_b.platform_fee_paise + v_b.transaction_fee_paise + v_b.tax_paise,
      v_b.platform_fee_paise + v_b.transaction_fee_paise + v_b.tax_paise, v_b.tax_paise, v_mode
    FROM public.rides r WHERE r.id = v_b.ride_id
    RETURNING * INTO v_p;
    v_fresh := true;
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'amount_paise', v_p.amount_paise, 'currency', v_p.currency, 'state', v_p.state,
    'gateway_order_id', v_p.gateway_order_id, 'booking_reference', v_b.booking_reference, 'fresh', v_fresh, 'mode', v_p.mode);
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
      'The total for ' || NEW.booking_reference || ' is ' || private.rupees_text((NEW.contribution_paise + NEW.platform_fee_paise + NEW.transaction_fee_paise + NEW.tax_paise)::bigint) || '. Pay it on your booking page.',
      '/customer/ridemate/bookings/' || NEW.id, 'pay:' || NEW.id);
  END IF;
  RETURN NULL;
END;
$function$;

DROP FUNCTION public.record_ride_payment(TEXT, TEXT, BIGINT, TEXT, TEXT, TIMESTAMPTZ);
CREATE OR REPLACE FUNCTION public.record_ride_payment(p_order_id text, p_payment_id text, p_amount_paise bigint, p_currency text, p_method text, p_paid_at timestamp with time zone, p_gateway_fee_paise bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  UPDATE public.ride_payments SET gateway_fee_paise = p_gateway_fee_paise WHERE id = v_p.id AND p_gateway_fee_paise >= 0 AND gateway_fee_paise IS DISTINCT FROM p_gateway_fee_paise;
  RETURN jsonb_build_object('status', 'paid');
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_booking_payment(p_booking_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
  SELECT jsonb_build_object('share_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_open(b.passenger_id, r.payment_mode), 'test', b.contribution_paise > 0 AND r.payment_mode = 'test', 'timing', b.payment_timing,
      'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0), 'disputed', private.ride_disputed(b.id), 'final', b.fare ? 'final_paise', 'agreed_paise', b.fare->'agreed_paise', 'seat_paise', b.fare->'seat_paise',
      'share_now_paise', CASE WHEN b.payment_timing = 'after' AND b.contribution_paise > 0 AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') THEN least(b.contribution_paise, private.ride_share_now(b)) END,
      'fare', CASE WHEN b.contribution_paise > 0 THEN r.fare END, 'part', b.to_fraction - b.from_fraction, 'seats', b.seats)
    || CASE WHEN b.passenger_id = auth.uid()
      THEN jsonb_build_object('amount_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise,
        'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'tax_paise', b.tax_paise, 'payout_utr', NULL)
      ELSE jsonb_build_object('amount_paise', b.contribution_paise, 'payout_utr', p.payout_utr, 'payout_at', p.payout_at) END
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
      'tax_percent', r.fee_tax_percent, 'fare', r.fare, 'travelling', r.reserved_seats,
      'test', r.payment_mode = 'test', 'timing', (SELECT f.payment_timing FROM public.ride_feature_flags f WHERE f.id = 1))), '{}'::jsonb)
  FROM public.rides r
  WHERE r.id = ANY (p_ride_ids[1:50]) AND r.contribution_paise > 0
    AND (r.rider_id = auth.uid() OR (r.status = 'PUBLISHED' AND private.ride_access_allowed() AND NOT private.ride_blocked(auth.uid(), r.rider_id)));
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_for_edit(p_ride_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('id', v_r.id, 'ride_reference', v_r.ride_reference, 'status', v_r.status, 'vehicle_id', v_r.vehicle_id,
    'pickup', jsonb_build_object('name', v_r.pickup_name, 'address', v_r.pickup_address, 'lat', v_r.pickup_lat, 'lon', v_r.pickup_lon, 'state', v_r.pickup_state),
    'destination', jsonb_build_object('name', v_r.destination_name, 'address', v_r.destination_address, 'lat', v_r.destination_lat, 'lon', v_r.destination_lon, 'state', v_r.destination_state),
    'stops', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', s.stop_name, 'address', s.stop_address, 'lat', s.stop_lat, 'lon', s.stop_lon) ORDER BY s.stop_order), '[]'::jsonb) FROM public.ride_stops s WHERE s.ride_id = v_r.id),
    'departure_at', v_r.departure_at, 'occupants', v_r.existing_occupants, 'seats', v_r.seats_offered, 'waiting_minutes', v_r.waiting_time_minutes, 'max_detour', v_r.max_detour_meters,
    'luggage', v_r.luggage_allowance, 'helmet', v_r.helmet_available, 'instant', v_r.instant_booking, 'ac', v_r.ac_available, 'smoking', v_r.smoking_allowed, 'pets', v_r.pets_allowed,
    'notes', v_r.notes, 'community_id', v_r.college_id, 'contribution_paise', v_r.contribution_paise,
    'has_passengers', EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = v_r.id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')));
END;
$function$;

-- A completed ride that nobody has paid: a reminder after 1, 3 and 7 days. No amount is ever taken without the passenger.
CREATE FUNCTION private.remind_ride_payments() RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FILTER (WHERE private.ride_notify(d.passenger_id, 'PAYMENT_DUE', 'Your ride is not paid yet',
      'Please pay ' || private.rupees_text(d.total) || ' for ' || d.booking_reference || ' on your booking page. If something was wrong with the ride, question the booking there.', '/customer/ridemate/bookings/' || d.id, 'pay' || d.stage || ':' || d.id))::integer
  FROM (SELECT b.id, b.passenger_id, b.booking_reference, (b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise)::bigint AS total,
      CASE WHEN b.completed_at < now() - interval '7 days' THEN 7 WHEN b.completed_at < now() - interval '3 days' THEN 3 ELSE 1 END AS stage
    FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
    WHERE b.status = 'COMPLETED' AND b.payment_timing = 'after' AND b.contribution_paise > 0 AND b.completed_at BETWEEN now() - interval '30 days' AND now() - interval '1 day'
      AND private.ride_payments_open(b.passenger_id, r.payment_mode) AND NOT private.ride_disputed(b.id)
      AND NOT EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id AND p.state NOT IN ('creating', 'ready'))) d;
$$;
DO $do$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN PERFORM cron.schedule('ridemate-payment-reminder-daily', '10 5 * * *', 'SELECT private.remind_ride_payments()'); END IF;
END $do$;

-- Every ride of the caller that costs something: what a passenger owes and paid, or what a driver gets back.
CREATE FUNCTION public.get_my_ride_payments(p_role TEXT) RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('booking_id', b.id, 'booking_reference', b.booking_reference, 'ride_reference', r.ride_reference, 'status', b.status, 'departure_at', r.departure_at, 'completed_at', b.completed_at, 'from', b.pickup_name, 'to', b.drop_name, 'seats', b.seats,
      'state', coalesce(p.state, 'unpaid'), 'test', r.payment_mode = 'test', 'enabled', private.ride_payments_open(b.passenger_id, r.payment_mode), 'disputed', private.ride_disputed(b.id), 'share_paise', b.contribution_paise, 'paid_at', p.paid_at)
    || CASE WHEN p_role = 'driver' THEN jsonb_build_object('passenger', m.display_name, 'payout_paise', p.payout_paise, 'payout_at', p.payout_at, 'payout_utr', p.payout_utr, 'due_paise', CASE WHEN p.state = 'payout_due' THEN private.ride_payable_paise(p) END)
      ELSE jsonb_build_object('driver', m.display_name, 'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'tax_paise', b.tax_paise,
        'amount_paise', coalesce(p.amount_paise, b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise), 'refunded_paise', coalesce(p.refunded_paise, 0), 'payment_id', p.gateway_payment_id, 'method', p.method) END
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  LEFT JOIN public.ride_members m ON m.user_id = CASE WHEN p_role = 'driver' THEN b.passenger_id ELSE r.rider_id END
  WHERE auth.uid() IS NOT NULL AND CASE WHEN p_role = 'driver' THEN r.rider_id ELSE b.passenger_id END = auth.uid() AND b.contribution_paise > 0
    AND (b.status = 'COMPLETED' OR p.state NOT IN ('creating', 'ready'))
  ORDER BY r.departure_at DESC, b.id LIMIT 100;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_payments(p_state text DEFAULT NULL::text, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', p.id, 'state', p.state, 'test', p.mode = 'test', 'amount_paise', p.amount_paise, 'fee_paise', p.fee_paise, 'share_paise', p.amount_paise - p.fee_paise, 'tax_paise', p.tax_paise, 'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise,
      'gateway_fee_paise', p.gateway_fee_paise, 'disputed', private.ride_disputed(b.id), 'ride_reference', r.ride_reference, 'refunded_paise', p.refunded_paise,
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

CREATE OR REPLACE FUNCTION public.mark_ride_payout_done(p_payment_id uuid, p_utr text, p_paise integer, p_upi text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_admin(); v_p public.ride_payments%ROWTYPE; v_utr TEXT := upper(trim(coalesce(p_utr, '')));
BEGIN
  IF v_utr !~ '^[A-Z0-9]{8,30}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the UTR of the transfer' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_admin = v_p.driver_id THEN RAISE EXCEPTION 'FORBIDDEN: Another reviewer must record your payout' USING ERRCODE = 'P0001'; END IF;
  IF v_p.state <> 'payout_due' THEN RAISE EXCEPTION 'INVALID_STATUS: No payout is due' USING ERRCODE = 'P0001'; END IF;
  IF private.ride_disputed(v_p.booking_id) THEN RAISE EXCEPTION 'DISPUTED: This booking is being checked. Decide the report first' USING ERRCODE = 'P0001'; END IF;
  IF p_paise IS DISTINCT FROM private.ride_payable_paise(v_p) OR coalesce(trim(p_upi), '') = '' THEN
    RAISE EXCEPTION 'PAYMENT_CHANGED: The amount has changed. Reload and check again' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ride_payments WHERE payout_utr = v_utr) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This UTR is already recorded' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_payments SET state = 'payout_done', payout_utr = v_utr, payout_upi = trim(p_upi), payout_paise = p_paise,
    payout_at = now(), payout_by = v_admin, updated_at = now() WHERE id = p_payment_id;
  PERFORM private.ride_notify(v_p.driver_id, 'PAYOUT_SENT', 'Contribution sent', private.rupees_text(p_paise) || ' was sent to your UPI ID. UTR ' || v_utr || '.');
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'RECORD_PAYOUT', p_payment_id::text, jsonb_build_object('utr', v_utr, 'paise', p_paise, 'fee_paise', v_p.fee_paise, 'upi', trim(p_upi)));
  RETURN jsonb_build_object('id', p_payment_id, 'state', 'payout_done');
END;
$function$;

CREATE OR REPLACE FUNCTION public.repeat_ride(p_ride_id uuid, p_departures timestamp with time zone[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_at TIMESTAMPTZ; v_id UUID; v_count INTEGER := 0; v_fare JSONB;
BEGIN
  IF v_uid IS NULL OR NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status IN ('DRAFT', 'CANCELLED') THEN RAISE EXCEPTION 'INVALID_STATUS: Publish this ride before you repeat it' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(cardinality(p_departures), 0) NOT BETWEEN 1 AND 14 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose 1 to 14 dates' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.rides SET series_id = coalesce(series_id, p_ride_id) WHERE id = p_ride_id RETURNING series_id INTO v_r.series_id;
  FOREACH v_at IN ARRAY p_departures LOOP
    IF v_at IS NULL OR v_at > now() + interval '60 days' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Dates must be within 60 days' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, pickup_city, pickup_state,
      destination_name, destination_address, destination_lat, destination_lon, destination_city, destination_state,
      departure_at, estimated_arrival_at, route_distance_meters, route_duration_seconds, existing_occupants, seats_offered,
      waiting_time_minutes, max_detour_meters, luggage_allowance, helmet_available, notes, visibility, college_id,
      instant_booking, ac_available, smoking_allowed, pets_allowed, contribution_paise, series_id)
    VALUES (v_uid, v_r.vehicle_id, v_r.pickup_name, v_r.pickup_address, v_r.pickup_lat, v_r.pickup_lon, v_r.pickup_city, v_r.pickup_state,
      v_r.destination_name, v_r.destination_address, v_r.destination_lat, v_r.destination_lon, v_r.destination_city, v_r.destination_state,
      v_at, v_at + make_interval(secs => v_r.route_duration_seconds), v_r.route_distance_meters, v_r.route_duration_seconds, v_r.existing_occupants, v_r.seats_offered,
      v_r.waiting_time_minutes, v_r.max_detour_meters, v_r.luggage_allowance, v_r.helmet_available, v_r.notes, v_r.visibility, v_r.college_id,
      v_r.instant_booking, v_r.ac_available, v_r.smoking_allowed, v_r.pets_allowed, v_r.contribution_paise, v_r.series_id)
    RETURNING id INTO v_id;
    INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
    SELECT v_id, route_line, is_provisional FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
    INSERT INTO public.ride_stops (ride_id, stop_order, stop_name, stop_address, stop_lat, stop_lon)
    SELECT v_id, stop_order, stop_name, stop_address, stop_lat, stop_lon FROM public.ride_stops WHERE ride_id = p_ride_id;
    -- The fuel price may have changed since then. The share moves only as far as today's limits ask for.
    v_fare := CASE WHEN v_r.contribution_paise > 0 THEN private.ride_fare(v_id, v_r.seats_offered) END;
    IF (v_fare->>'max_paise')::integer >= 100 THEN
      UPDATE public.rides SET contribution_paise = greatest((v_fare->>'min_paise')::integer, least((v_fare->>'max_paise')::integer, v_r.contribution_paise)) WHERE id = v_id;
    END IF;
    BEGIN
      PERFORM public.publish_ride(v_id);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM LIKE 'TIME_CONFLICT%' THEN -- all dates or none, and the driver learns which one is in the way
        RAISE EXCEPTION 'TIME_CONFLICT: You already have a ride on %. Nothing was published.', to_char(v_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon, HH12:MI am') USING ERRCODE = 'P0001';
      END IF;
      RAISE;
    END;
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('created', v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_ride_vehicle(p_vehicle_type text, p_manufacturer text, p_model text, p_registration_number text, p_vehicle_colour text, p_fuel_type text, p_registered_seating_capacity integer, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid UUID := auth.uid(); v_plate TEXT := upper(regexp_replace(coalesce(p_registration_number, ''), '[^A-Za-z0-9]', '', 'g')); v_year INTEGER := nullif(p_details->>'manufacturing_year', '')::integer;
  v_other public.ride_vehicles%ROWTYPE; v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('vehicle');
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Authentication required' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = v_uid AND membership_status IN ('pending', 'active')) THEN RAISE EXCEPTION 'FORBIDDEN: Active or pending RideMate membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.check_ride_vehicle(p_vehicle_type, p_manufacturer, p_model, v_plate, p_vehicle_colour, v_year);
  PERFORM private.check_ride_mileage(p_vehicle_type, p_fuel_type, nullif(p_details->>'mileage', '')::numeric);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_plate:' || v_plate, 0));
  IF (SELECT count(*) FROM public.ride_vehicles WHERE owner_id = v_uid AND is_active) >= 10 THEN RAISE EXCEPTION 'LIMIT_REACHED: You can keep 10 vehicles' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_other FROM public.ride_vehicles WHERE registration_number = v_plate AND (is_active OR verification_status = 'suspended') ORDER BY is_active DESC LIMIT 1;
  IF FOUND THEN
    IF v_other.owner_id = v_uid AND v_other.is_active THEN RAISE EXCEPTION 'DUPLICATE_VEHICLE: You already added this vehicle' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.ride_registration_conflicts (registration_number, vehicle_id, claimant_id) VALUES (v_plate, v_other.id, v_uid) ON CONFLICT DO NOTHING;
    IF FOUND THEN PERFORM private.tell_ride_reviewers('Same number plate twice', 'Two members entered the same number plate.', '/admin/ridemate?section=conflicts', 'conflict:' || v_other.id || v_uid); END IF;
    RETURN jsonb_build_object('conflict', true, 'message', 'This number plate is already registered. Our team will find out who may use the vehicle and tell you.');
  END IF;
  INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, manufacturing_year, has_ac, boot_space, mileage)
  VALUES (v_uid, p_vehicle_type, trim(p_manufacturer), trim(p_model), v_plate, trim(p_vehicle_colour), trim(p_fuel_type), p_registered_seating_capacity, v_year,
    coalesce((p_details->>'has_ac')::boolean, false), CASE WHEN private.is_two_wheeler(p_vehicle_type) THEN 'none' ELSE coalesce(p_details->>'boot_space', 'none') END, nullif(p_details->>'mileage', '')::numeric)
  RETURNING id INTO v_id;
  PERFORM private.ride_audit(v_uid, 'ADD_VEHICLE', 'ride_vehicles', v_id, 'details', NULL, 'pending', NULL);
  RETURN jsonb_build_object('vehicle_id', v_id, 'registration_number', v_plate, 'verification_status', 'pending');
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_ride_vehicle(p_vehicle_id uuid, p_details jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_v public.ride_vehicles%ROWTYPE; v_n public.ride_vehicles%ROWTYPE;
BEGIN
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = auth.uid() AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.verification_status = 'suspended' THEN RAISE EXCEPTION 'FORBIDDEN: This vehicle is suspended. Contact us.' USING ERRCODE = 'P0001'; END IF;
  v_n := v_v;
  v_n.manufacturer := trim(coalesce(p_details->>'manufacturer', v_v.manufacturer)); v_n.model := trim(coalesce(p_details->>'model', v_v.model)); v_n.vehicle_colour := trim(coalesce(p_details->>'vehicle_colour', v_v.vehicle_colour));
  v_n.registration_number := upper(regexp_replace(coalesce(p_details->>'registration_number', v_v.registration_number), '[^A-Za-z0-9]', '', 'g')); v_n.fuel_type := trim(coalesce(p_details->>'fuel_type', v_v.fuel_type));
  v_n.manufacturing_year := coalesce((p_details->>'manufacturing_year')::integer, v_v.manufacturing_year); v_n.registered_seating_capacity := coalesce((p_details->>'registered_seating_capacity')::integer, v_v.registered_seating_capacity);
  v_n.has_ac := coalesce((p_details->>'has_ac')::boolean, v_v.has_ac); v_n.boot_space := CASE WHEN private.is_two_wheeler(v_v.vehicle_type) THEN 'none' ELSE coalesce(p_details->>'boot_space', v_v.boot_space) END;
  PERFORM private.check_ride_vehicle(v_v.vehicle_type, v_n.manufacturer, v_n.model, v_n.registration_number, v_n.vehicle_colour, v_n.manufacturing_year);
  IF v_n.registration_number <> v_v.registration_number AND EXISTS (SELECT 1 FROM public.ride_vehicles WHERE registration_number = v_n.registration_number AND id <> p_vehicle_id AND (is_active OR verification_status = 'suspended')) THEN
    RAISE EXCEPTION 'DUPLICATE_VEHICLE: This number plate is already registered. Contact us if it is yours.' USING ERRCODE = 'P0001';
  END IF;
  IF (v_n.manufacturer, v_n.model, v_n.vehicle_colour, v_n.registration_number, v_n.fuel_type, v_n.manufacturing_year, v_n.registered_seating_capacity)
    IS DISTINCT FROM (v_v.manufacturer, v_v.model, v_v.vehicle_colour, v_v.registration_number, v_v.fuel_type, v_v.manufacturing_year, v_v.registered_seating_capacity) THEN
    v_n.verification_status := 'pending';
  END IF;
  UPDATE public.ride_vehicles SET manufacturer = v_n.manufacturer, model = v_n.model, vehicle_colour = v_n.vehicle_colour, registration_number = v_n.registration_number, fuel_type = v_n.fuel_type, manufacturing_year = v_n.manufacturing_year,
    registered_seating_capacity = v_n.registered_seating_capacity, has_ac = v_n.has_ac, mileage = CASE WHEN v_n.fuel_type = v_v.fuel_type THEN v_v.mileage END, boot_space = v_n.boot_space, verification_status = v_n.verification_status, updated_at = now() WHERE id = p_vehicle_id;
  -- Papers and photos of another plate prove nothing about this one.
  IF v_n.registration_number <> v_v.registration_number THEN
    UPDATE public.ride_documents SET status = 'resubmission_required', rejection_reason = 'The number plate was corrected. Send this again for the new number.' WHERE vehicle_id = p_vehicle_id AND status IN ('approved', 'pending', 'under_review');
  END IF;
  IF v_n.verification_status = 'pending' AND v_v.verification_status <> 'pending' OR v_n.registration_number <> v_v.registration_number THEN
    PERFORM private.ride_audit(auth.uid(), 'CORRECT_VEHICLE', 'ride_vehicles', p_vehicle_id, 'details', v_v.verification_status, v_n.verification_status, NULL);
    PERFORM private.recheck_driver_rides(auth.uid());
  END IF;
  RETURN jsonb_build_object('updated', true, 'verification_status', v_n.verification_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_member(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_out JSONB; v_on DATE := private.ist_today();
BEGIN
  PERFORM private.require_ride_admin();
  SELECT jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'legal_name', m.legal_name, 'date_of_birth', m.date_of_birth, 'city', m.city, 'state', m.state, 'category', m.member_category, 'email', u.email,
      'phone', p.phone, 'phone_verified_at', CASE WHEN m.verified_phone = p.phone THEN m.phone_verified_at END, 'status', m.membership_status, 'identity', m.identity_verification_status,
      'suspension_reason', m.suspension_reason, 'created_at', m.created_at, 'person', private.ride_public_person(m.user_id),
      'student', (SELECT to_jsonb(s) - 'user_id' FROM public.ride_student_profiles s WHERE s.user_id = m.user_id),
      'checks', private.ride_checks_json(m.user_id, 'member') || private.ride_checks_json(m.user_id, 'student') || private.ride_checks_json(m.user_id, 'driver'),
      'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'category', d.doc_category, 'side', d.side, 'doc_type', d.doc_type, 'number', d.doc_number, 'classes', d.licence_classes, 'code', d.challenge_code, 'status', d.status, 'expires_at', d.expires_at,
          'reason', d.rejection_reason, 'mime_type', d.mime_type, 'vehicle_id', d.vehicle_id, 'created_at', d.created_at, 'reviewer', r.full_name,
          'corrected', EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.replaced_by_id = d.id AND o.rejection_reason IS NOT NULL),
          -- The same file or licence number in another account is a reason to look closer.
          'also_used', EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.owner_id <> d.owner_id AND (o.content_hash = d.content_hash OR (o.doc_number = d.doc_number AND o.doc_category = d.doc_category)))) ORDER BY d.created_at DESC), '[]'::jsonb)
        FROM public.ride_documents d LEFT JOIN public.profiles r ON r.id = d.assigned_to WHERE d.owner_id = m.user_id AND d.status <> 'replaced'),
      'vehicles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model, 'vehicle_type', v.vehicle_type, 'registration', v.registration_number, 'year', v.manufacturing_year, 'fuel', v.fuel_type, 'mileage', v.mileage,
          'capacity', v.registered_seating_capacity, 'status', v.verification_status, 'is_active', v.is_active, 'reason', v.rejection_reason, 'ready', private.ride_driver_ready(m.user_id, v.id, v_on), 'licence_fits', private.ride_licence_covers(m.user_id, v.vehicle_type),
          'checks', CASE WHEN v.is_active THEN private.ride_checks_json(m.user_id, 'vehicle', v.id) ELSE '[]'::jsonb END) ORDER BY v.is_active DESC, v.created_at DESC), '[]'::jsonb) FROM public.ride_vehicles v WHERE v.owner_id = m.user_id),
      'requests', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'vehicle_id', q.vehicle_id, 'category', q.doc_category, 'side', q.side, 'instructions', q.instructions, 'created_at', q.created_at) ORDER BY q.created_at), '[]'::jsonb) FROM public.ride_document_requests q WHERE q.owner_id = m.user_id AND q.status = 'open'),
      'reports', (SELECT count(*) FROM public.ride_safety_reports s WHERE s.reported_id = m.user_id),
      'history', (SELECT coalesce(jsonb_agg(h ORDER BY h.created_at DESC), '[]'::jsonb) FROM (SELECT a.action, a.item, a.previous_status, a.new_status, a.reason, a.created_at, r.full_name AS actor FROM public.ride_verification_audit a LEFT JOIN public.profiles r ON r.id = a.actor_id
        WHERE a.target_user_id = m.user_id ORDER BY a.created_at DESC LIMIT 40) h))
    INTO v_out FROM public.ride_members m JOIN auth.users u ON u.id = m.user_id LEFT JOIN public.profiles p ON p.id = m.user_id WHERE m.user_id = p_user_id;
  IF v_out IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN v_out;
END;
$function$;

DROP FUNCTION public.set_ride_platform_fee(NUMERIC, NUMERIC, INTEGER, TEXT);
CREATE OR REPLACE FUNCTION public.set_ride_platform_fee(p_car numeric, p_two_wheeler numeric, p_transaction_paise integer, p_note text, p_scooter numeric DEFAULT NULL::numeric, p_tax numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_transaction_paise IS NULL
    OR p_car NOT BETWEEN 0 AND 100 OR p_two_wheeler NOT BETWEEN 0 AND 100 OR p_transaction_paise NOT BETWEEN 0 AND 10000 OR p_scooter NOT BETWEEN 0 AND 100 OR p_tax NOT BETWEEN 0 AND 50 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 100 percent, and a transaction fee of ₹0 to ₹100' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_feature_flags SET car_fee_percent = p_car, two_wheeler_fee_percent = p_two_wheeler, transaction_fee_paise = p_transaction_paise,
    scooter_fee_percent = coalesce(p_scooter, scooter_fee_percent), fee_tax_percent = coalesce(p_tax, fee_tax_percent),
    updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FEE', 'platform_fee', jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'scooter', p_scooter, 'transaction_paise', p_transaction_paise, 'tax', p_tax, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'transaction_paise', p_transaction_paise);
END;
$function$;

-- Settings ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.set_ride_fuel_prices(p_prices JSONB, p_note TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old JSONB; v_new JSONB; v_k TEXT; v_p NUMERIC;
BEGIN
  SELECT fuel_prices INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  v_new := v_old;
  IF p_prices IS NULL OR jsonb_typeof(p_prices) <> 'object' OR p_prices = '{}' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter at least one price' USING ERRCODE = 'P0001'; END IF;
  FOR v_k, v_p IN SELECT key, value::numeric FROM jsonb_each_text(p_prices) LOOP
    IF v_k NOT IN ('petrol', 'diesel', 'cng', 'electric') OR v_p <> round(v_p) OR v_p NOT BETWEEN (CASE WHEN v_k = 'electric' THEN 100 ELSE 1000 END) AND (CASE WHEN v_k = 'electric' THEN 10000 ELSE 50000 END) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Use ₹10 to ₹500 for petrol, diesel and CNG, and ₹1 to ₹100 per unit for charging' USING ERRCODE = 'P0001';
    END IF;
    v_new := CASE WHEN v_p IS NULL THEN v_new - v_k ELSE v_new || jsonb_build_object(v_k, jsonb_build_object('paise', v_p::integer, 'at', now())) END;
  END LOOP;
  UPDATE public.ride_feature_flags SET fuel_prices = v_new, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_FUEL_PRICES', 'fuel_prices', jsonb_build_object('from', v_old, 'to', v_new, 'note', private.ride_note(p_note)));
  RETURN v_new;
END;
$$;

CREATE FUNCTION public.set_ride_fare_rules(p_limits JSONB, p_below INTEGER, p_above INTEGER, p_note TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old public.ride_feature_flags%ROWTYPE;
BEGIN
  IF p_below IS NULL OR p_above IS NULL OR p_below NOT BETWEEN 0 AND 100 OR p_above NOT BETWEEN 0 AND 50 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 100 percent below the average and 0 to 50 percent above it' USING ERRCODE = 'P0001';
  END IF;
  IF p_limits IS NULL OR (SELECT count(*) FROM unnest(ARRAY['car', 'two_wheeler', 'electric_car', 'electric_two_wheeler']) k
      WHERE jsonb_typeof(p_limits->k->0) = 'number' AND jsonb_typeof(p_limits->k->1) = 'number' AND (p_limits->k->>0)::numeric >= 1 AND (p_limits->k->>1)::numeric <= 300 AND (p_limits->k->>0)::numeric < (p_limits->k->>1)::numeric) <> 4 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter a lowest and a highest mileage from 1 to 300 for every kind of vehicle' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET mileage_limits = p_limits, share_below_percent = p_below, share_above_percent = p_above, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_FARE_RULES', 'fare_rules', jsonb_build_object(
    'from', jsonb_build_object('mileage', v_old.mileage_limits, 'below', v_old.share_below_percent, 'above', v_old.share_above_percent), 'to', jsonb_build_object('mileage', p_limits, 'below', p_below, 'above', p_above), 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('below', p_below, 'above', p_above);
END;
$$;

-- The books. The driver's share is money that YatraSetu passes on, so it is never part of the revenue.
CREATE FUNCTION public.get_ride_accounts(p_from DATE, p_to DATE, p_test BOOLEAN DEFAULT false) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB; v_help BIGINT := 0;
BEGIN
  PERFORM private.require_ride_admin();
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose a first and a last day' USING ERRCODE = 'P0001'; END IF;
  IF NOT p_test THEN SELECT coalesce(sum(approved_paise), 0) INTO v_help FROM public.ride_fraud_claims WHERE paid_at IS NOT NULL AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN p_from AND p_to; END IF;
  WITH p AS (SELECT x.*, b.platform_fee_paise, b.transaction_fee_paise, x.state IN ('payout_due', 'payout_done') AS earned, private.ride_payable_paise(x) AS payable
    FROM public.ride_payments x JOIN public.ride_bookings b ON b.id = x.booking_id
    WHERE x.gateway_payment_id IS NOT NULL AND x.mode = CASE WHEN p_test THEN 'test' ELSE 'live' END AND (x.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN p_from AND p_to),
  s AS (SELECT count(*) AS payments, coalesce(sum(amount_paise), 0) AS collected, coalesce(sum(refunded_paise), 0) AS refunded, coalesce(sum(payout_paise) FILTER (WHERE state = 'payout_done'), 0) AS drivers_paid,
      coalesce(sum(payable) FILTER (WHERE state = 'payout_due'), 0) AS drivers_due, coalesce(sum(amount_paise - refunded_paise) FILTER (WHERE NOT earned), 0) AS undecided,
      coalesce(sum(platform_fee_paise) FILTER (WHERE earned), 0) AS percent_fee, coalesce(sum(transaction_fee_paise) FILTER (WHERE earned), 0) AS fixed_fee, coalesce(sum(tax_paise) FILTER (WHERE earned), 0) AS tax,
      coalesce(sum(gateway_fee_paise), 0) AS gateway, count(*) FILTER (WHERE gateway_fee_paise IS NULL) AS gateway_unknown FROM p)
  SELECT to_jsonb(s) || jsonb_build_object('fraud_assistance', v_help, 'net', s.collected - s.refunded - s.drivers_paid - s.drivers_due - s.undecided - s.tax - s.gateway - v_help) INTO v FROM s;
  RETURN v;
END;
$$;

DO $$ DECLARE f RECORD; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE (n.nspname = 'private' AND p.proname IN ('ride_energy', 'check_ride_mileage', 'ride_fare_for', 'ride_fare', 'ride_fee_percent', 'check_ride_share', 'ride_fees', 'ride_share_now', 'finish_ride_fare', 'ride_disputed', 'remind_ride_payments'))
    OR (n.nspname = 'public' AND p.proname IN ('set_ride_vehicle_mileage', 'preview_ride_fare', 'get_my_ride_payments', 'set_ride_platform_fee', 'set_ride_fuel_prices', 'set_ride_fare_rules', 'get_ride_accounts', 'record_ride_payment')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    IF f.nspname = 'public' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s', f.sig, CASE WHEN f.proname = 'record_ride_payment' THEN 'service_role' ELSE 'authenticated, service_role' END); END IF;
  END LOOP;
END $$;
