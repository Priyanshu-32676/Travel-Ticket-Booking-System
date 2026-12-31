-- RideMate petrol and toll contributions, paid through Razorpay.
-- Off by default (payments_enabled). Separate from the ticket booking payments: no table,
-- function or trigger of that module is changed here.
-- Paise everywhere. A contribution is a share of running cost, never a fare: the database
-- caps it so that everyone in the vehicle, including the driver, bears an equal part.

-- 1. Switch and rates ----------------------------------------------------------
ALTER TABLE public.ride_feature_flags
  ADD COLUMN payments_enabled BOOLEAN NOT NULL DEFAULT false,
  -- Fuel plus typical toll for the whole vehicle, per km. Reviewers can change these.
  ADD COLUMN car_paise_per_km INTEGER NOT NULL DEFAULT 800 CHECK (car_paise_per_km BETWEEN 100 AND 3000),
  ADD COLUMN two_wheeler_paise_per_km INTEGER NOT NULL DEFAULT 250 CHECK (two_wheeler_paise_per_km BETWEEN 50 AND 1000);

-- Per seat for the driver's whole route. 0 means free, which stays the default.
ALTER TABLE public.rides ADD COLUMN contribution_paise INTEGER NOT NULL DEFAULT 0
  CHECK (contribution_paise >= 0 AND contribution_paise % 100 = 0);
-- What this passenger owes in total. Fixed when they book.
ALTER TABLE public.ride_bookings ADD COLUMN contribution_paise INTEGER NOT NULL DEFAULT 0 CHECK (contribution_paise >= 0);

-- 2. Tables --------------------------------------------------------------------
CREATE TABLE public.ride_payout_accounts (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_name TEXT NOT NULL CHECK (length(account_name) BETWEEN 2 AND 80),
  upi_id TEXT NOT NULL CHECK (upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- creating -> ready -> paid -> payout_due -> payout_done
--                          \-> refund_due -> refunded
--                          \-> on_hold (no-show: a reviewer decides)
-- No ON DELETE CASCADE: money records must outlive the booking.
CREATE TABLE public.ride_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.ride_bookings(id),
  passenger_id UUID NOT NULL REFERENCES public.profiles(id),
  driver_id UUID NOT NULL REFERENCES public.profiles(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 100),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  state TEXT NOT NULL DEFAULT 'creating' CHECK (state IN
    ('creating', 'ready', 'paid', 'on_hold', 'payout_due', 'payout_done', 'refund_due', 'refunded')),
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  method TEXT,
  paid_at TIMESTAMPTZ,
  refunded_paise INTEGER NOT NULL DEFAULT 0 CHECK (refunded_paise BETWEEN 0 AND amount_paise),
  payout_utr TEXT UNIQUE,
  payout_upi TEXT,
  payout_paise INTEGER,
  payout_at TIMESTAMPTZ,
  payout_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (state IN ('creating', 'ready') OR gateway_payment_id IS NOT NULL)
);
CREATE INDEX idx_ride_payments_state ON public.ride_payments (state, created_at);

ALTER TABLE public.ride_payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_payout_accounts, public.ride_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ride_payout_accounts TO authenticated;
CREATE POLICY ride_payout_accounts_own ON public.ride_payout_accounts FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT, UPDATE ON public.ride_payments TO service_role;

-- 3. The limit -----------------------------------------------------------------
-- Running cost of the trip divided by everyone in the vehicle. The route comes from the
-- driver's browser, so a detour far beyond the direct distance does not raise the limit.
CREATE FUNCTION private.ride_contribution_cap(p_ride_id UUID, p_seats INTEGER)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (floor(
    least(r.route_distance_meters, extensions.ST_Distance(r.pickup_point, r.destination_point) * 1.6 + 5000) / 1000
    * CASE WHEN private.is_two_wheeler(v.vehicle_type) THEN f.two_wheeler_paise_per_km ELSE f.car_paise_per_km END
    / (r.existing_occupants + p_seats) / 100) * 100)::integer
  FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id, public.ride_feature_flags f
  WHERE r.id = p_ride_id AND f.id = 1;
$$;

CREATE FUNCTION private.ride_payments_on()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT payments_enabled AND NOT maintenance_mode FROM public.ride_feature_flags WHERE id = 1), false);
$$;

CREATE FUNCTION public.save_ride_payout_account(p_name TEXT, p_upi TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.ride_access_allowed() THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 80
    OR coalesce(trim(p_upi), '') !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter the account holder name and a valid UPI ID' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_payout_accounts (user_id, account_name, upi_id) VALUES (auth.uid(), trim(p_name), trim(p_upi))
  ON CONFLICT (user_id) DO UPDATE SET account_name = EXCLUDED.account_name, upi_id = EXCLUDED.upi_id, updated_at = now();
  RETURN jsonb_build_object('saved', true);
END;
$$;

CREATE FUNCTION public.set_ride_contribution(p_ride_id UUID, p_paise INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE; v_cap INTEGER;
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
    PERFORM private.require_ride_flag('payments_enabled');
    IF v_cap IS NULL THEN RAISE EXCEPTION 'ROUTE_REQUIRED: Calculate the road route first' USING ERRCODE = 'P0001'; END IF;
    IF p_paise > v_cap THEN
      RAISE EXCEPTION 'CONTRIBUTION_TOO_HIGH: The contribution can be at most ₹% per seat for this trip', v_cap / 100 USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ride_payout_accounts WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'PAYOUT_REQUIRED: Add the UPI ID where you want to receive contributions' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.rides SET contribution_paise = p_paise, updated_at = now() WHERE id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'contribution_paise', p_paise, 'max_paise', v_cap);
END;
$$;

-- Checked again on publishing and when seats change, because both affect each person's share.
CREATE FUNCTION private.guard_ride_contribution()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cap INTEGER;
BEGIN
  IF OLD.status = 'DRAFT' THEN
    PERFORM private.require_ride_flag('payments_enabled');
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
$$;
CREATE TRIGGER ride_contribution_guard BEFORE UPDATE OF status, seats_offered ON public.rides
  FOR EACH ROW WHEN (NEW.status = 'PUBLISHED' AND NEW.contribution_paise > 0)
  EXECUTE FUNCTION private.guard_ride_contribution();

-- A passenger pays for the part of the route they travel, so seats sold twice on
-- different parts of the route never add up to more than one full share.
CREATE FUNCTION private.price_ride_booking()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_full INTEGER;
BEGIN
  SELECT contribution_paise INTO v_full FROM public.rides WHERE id = NEW.ride_id;
  NEW.contribution_paise := 0;
  IF v_full > 0 THEN
    PERFORM private.require_ride_flag('payments_enabled');
    NEW.contribution_paise := greatest(100, floor(v_full * NEW.seats * (NEW.to_fraction - NEW.from_fraction) / 100)::integer * 100);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_booking_price BEFORE INSERT ON public.ride_bookings
  FOR EACH ROW EXECUTE FUNCTION private.price_ride_booking();

-- No start code before payment. If payments are switched off later, rides already
-- agreed can still start, so nobody is stranded.
CREATE FUNCTION private.require_paid_before_start()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF private.ride_payments_on()
    AND EXISTS (SELECT 1 FROM public.ride_bookings WHERE id = NEW.booking_id AND contribution_paise > 0)
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.booking_id AND state = 'paid') THEN
    RAISE EXCEPTION 'PAYMENT_REQUIRED: Pay your share of the petrol and toll to get the start code' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_start_code_paid BEFORE INSERT OR UPDATE OF code_hash ON public.ride_start_codes
  FOR EACH ROW EXECUTE FUNCTION private.require_paid_before_start();

-- 4. Payment (service role only, called by the ridemate_payment functions) ------
CREATE FUNCTION private.ride_payment_state_for(p_booking_status TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_booking_status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') THEN 'paid'
    WHEN p_booking_status = 'COMPLETED' THEN 'payout_due'
    WHEN p_booking_status = 'NO_SHOW' THEN 'on_hold'
    ELSE 'refund_due' END;
$$;

CREATE FUNCTION public.reserve_ride_payment(p_passenger_id UUID, p_booking_id UUID)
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
  IF v_b.status NOT IN ('CONFIRMED', 'DRIVER_ARRIVED') OR v_b.contribution_paise < 100 THEN
    RAISE EXCEPTION 'INVALID_STATUS: This booking cannot be paid now' USING ERRCODE = 'P0001';
  END IF;
  IF v_p.id IS NULL THEN
    INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise)
    SELECT v_b.id, v_b.passenger_id, r.rider_id, v_b.contribution_paise FROM public.rides r WHERE r.id = v_b.ride_id
    RETURNING * INTO v_p;
    v_fresh := true;
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'amount_paise', v_p.amount_paise, 'currency', v_p.currency, 'state', v_p.state,
    'gateway_order_id', v_p.gateway_order_id, 'booking_reference', v_b.booking_reference, 'fresh', v_fresh);
END;
$$;

-- Called only after the function has fetched a captured payment from Razorpay.
CREATE FUNCTION public.record_ride_payment(p_order_id TEXT, p_payment_id TEXT, p_amount_paise BIGINT, p_currency TEXT, p_method TEXT, p_paid_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_p public.ride_payments%ROWTYPE; v_b public.ride_bookings%ROWTYPE; v_state TEXT;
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
    -- The booking may have been cancelled while the passenger was paying.
    v_state := private.ride_payment_state_for(v_b.status);
    UPDATE public.ride_payments SET state = v_state, gateway_payment_id = p_payment_id, method = left(p_method, 40),
      paid_at = coalesce(p_paid_at, now()), updated_at = now() WHERE id = v_p.id;
    IF v_state = 'refund_due' THEN
      PERFORM private.ride_notify(v_p.passenger_id, 'REFUND_DUE', 'Refund started', 'Booking ' || v_b.booking_reference || ' was already closed. YatraSetu will refund your payment.');
    ELSE
      PERFORM private.ride_notify(v_p.passenger_id, 'RIDE_PAID', 'Payment received', 'Your share for ' || v_b.booking_reference || ' is paid.');
      PERFORM private.ride_notify(v_p.driver_id, 'RIDE_PAID', 'Passenger has paid', 'The share for ' || v_b.booking_reference || ' is paid. You receive it after the ride.');
    END IF;
  END IF;
  RETURN jsonb_build_object('status', 'paid');
END;
$$;

-- p_refunded_paise is the total of processed refunds at Razorpay.
CREATE FUNCTION public.record_ride_refund(p_payment_id TEXT, p_refunded_paise BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_p public.ride_payments%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.ride_payments WHERE gateway_payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND OR p_refunded_paise IS NULL OR p_refunded_paise <= v_p.refunded_paise THEN RETURN; END IF;
  IF p_refunded_paise > v_p.amount_paise THEN RAISE EXCEPTION 'PAYMENT_MISMATCH' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_payments SET refunded_paise = p_refunded_paise,
    -- A finished payout stays on record even if the money is also refunded.
    state = CASE WHEN p_refunded_paise = amount_paise AND state <> 'payout_done' THEN 'refunded' ELSE state END,
    updated_at = now() WHERE id = v_p.id;
  PERFORM private.ride_notify(v_p.passenger_id, 'RIDE_REFUNDED', 'Refund sent', '₹' || (p_refunded_paise / 100)::text || ' was refunded to your original payment method.');
END;
$$;

CREATE FUNCTION private.settle_ride_payment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state TEXT := private.ride_payment_state_for(NEW.status); v_passenger UUID;
BEGIN
  IF v_state = 'paid' THEN RETURN NULL; END IF;
  UPDATE public.ride_payments SET state = v_state, updated_at = now()
  WHERE booking_id = NEW.id AND state = 'paid' RETURNING passenger_id INTO v_passenger;
  IF v_passenger IS NOT NULL AND v_state = 'refund_due' THEN
    PERFORM private.ride_notify(v_passenger, 'REFUND_DUE', 'Refund started', 'YatraSetu will refund your payment for ' || NEW.booking_reference || '.');
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ride_booking_settle AFTER UPDATE OF status ON public.ride_bookings
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION private.settle_ride_payment();

-- 5. What members see ------------------------------------------------------------
-- Contribution per seat of the rides a member is looking at. Free rides are left out.
CREATE FUNCTION public.get_ride_contributions(p_ride_ids UUID[])
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(r.id, r.contribution_paise), '{}'::jsonb) FROM public.rides r
  WHERE r.id = ANY (p_ride_ids[1:50]) AND r.contribution_paise > 0
    AND (r.rider_id = auth.uid() OR (r.status = 'PUBLISHED' AND private.ride_access_allowed() AND NOT private.ride_blocked(auth.uid(), r.rider_id)));
$$;

CREATE FUNCTION public.get_ride_booking_payment(p_booking_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('amount_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_on(),
    'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0),
    'payout_utr', CASE WHEN p.driver_id = auth.uid() THEN p.payout_utr END)
  FROM public.ride_bookings b LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  WHERE b.id = p_booking_id AND private.is_ride_booking_party(p_booking_id);
$$;

-- 6. Administration (designated reviewers only) -----------------------------------
CREATE FUNCTION public.get_ride_admin_payments(p_state TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', p.id, 'state', p.state, 'amount_paise', p.amount_paise, 'refunded_paise', p.refunded_paise,
      'payable_paise', p.amount_paise - p.refunded_paise, 'gateway_payment_id', p.gateway_payment_id, 'paid_at', p.paid_at,
      'booking_reference', b.booking_reference, 'booking_status', b.status, 'status_reason', b.status_reason, 'departure_at', r.departure_at,
      'passenger', pm.display_name, 'driver', dm.display_name, 'driver_phone', dp.phone,
      'payout_name', a.account_name, 'payout_upi', coalesce(p.payout_upi, a.upi_id), 'payout_utr', p.payout_utr, 'payout_at', p.payout_at)
    FROM public.ride_payments p JOIN public.ride_bookings b ON b.id = p.booking_id JOIN public.rides r ON r.id = b.ride_id
    LEFT JOIN public.ride_members pm ON pm.user_id = p.passenger_id LEFT JOIN public.ride_members dm ON dm.user_id = p.driver_id
    LEFT JOIN public.profiles dp ON dp.id = p.driver_id LEFT JOIN public.ride_payout_accounts a ON a.user_id = p.driver_id
    WHERE CASE WHEN p_state IS NULL THEN p.state IN ('on_hold', 'payout_due', 'refund_due') ELSE p.state = p_state END
    ORDER BY p.created_at, p.id LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE FUNCTION public.get_ride_payment_gateway_id(p_payment_id UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN (SELECT gateway_payment_id FROM public.ride_payments WHERE id = p_payment_id);
END;
$$;

-- Decides a no-show, or sends a disputed payout back to the passenger.
CREATE FUNCTION public.resolve_ride_payment(p_payment_id UUID, p_state TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_p public.ride_payments%ROWTYPE;
BEGIN
  IF length(trim(coalesce(p_note, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_admin IN (v_p.driver_id, v_p.passenger_id) THEN RAISE EXCEPTION 'FORBIDDEN: You are part of this booking' USING ERRCODE = 'P0001'; END IF;
  IF NOT coalesce((v_p.state = 'on_hold' AND p_state IN ('payout_due', 'refund_due')) OR (v_p.state = 'payout_due' AND p_state = 'refund_due'), false) THEN
    RAISE EXCEPTION 'INVALID_STATUS: This payment cannot be changed that way' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_payments SET state = p_state, updated_at = now() WHERE id = p_payment_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'RESOLVE_PAYMENT', p_payment_id::text, jsonb_build_object('from', v_p.state, 'to', p_state, 'note', trim(p_note)));
  RETURN jsonb_build_object('id', p_payment_id, 'state', p_state);
END;
$$;

-- Records a UPI transfer the reviewer has already made. This does not move money.
-- p_paise and p_upi are what the reviewer saw on screen, so a change in between is caught.
CREATE FUNCTION public.mark_ride_payout_done(p_payment_id UUID, p_utr TEXT, p_paise INTEGER, p_upi TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_p public.ride_payments%ROWTYPE; v_utr TEXT := upper(trim(coalesce(p_utr, '')));
BEGIN
  IF v_utr !~ '^[A-Z0-9]{8,30}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the UTR of the transfer' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_admin = v_p.driver_id THEN RAISE EXCEPTION 'FORBIDDEN: Another reviewer must record your payout' USING ERRCODE = 'P0001'; END IF;
  IF v_p.state <> 'payout_due' THEN RAISE EXCEPTION 'INVALID_STATUS: No payout is due' USING ERRCODE = 'P0001'; END IF;
  IF p_paise IS DISTINCT FROM v_p.amount_paise - v_p.refunded_paise OR coalesce(trim(p_upi), '') = '' THEN
    RAISE EXCEPTION 'PAYMENT_CHANGED: The amount has changed. Reload and check again' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ride_payments WHERE payout_utr = v_utr) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This UTR is already recorded' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_payments SET state = 'payout_done', payout_utr = v_utr, payout_upi = trim(p_upi), payout_paise = p_paise,
    payout_at = now(), payout_by = v_admin, updated_at = now() WHERE id = p_payment_id;
  PERFORM private.ride_notify(v_p.driver_id, 'PAYOUT_SENT', 'Contribution sent', '₹' || (p_paise / 100)::text || ' was sent to your UPI ID. UTR ' || v_utr || '.');
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'RECORD_PAYOUT', p_payment_id::text, jsonb_build_object('utr', v_utr, 'paise', p_paise, 'upi', trim(p_upi)));
  RETURN jsonb_build_object('id', p_payment_id, 'state', 'payout_done');
END;
$$;

CREATE FUNCTION public.set_ride_contribution_rates(p_car INTEGER, p_two_wheeler INTEGER, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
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
$$;

-- Same as before, plus payments_enabled.
CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag TEXT, p_enabled BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_enabled IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'maintenance_mode') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Unknown setting' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  EXECUTE format('UPDATE public.ride_feature_flags SET %I = $1, updated_by = $2, updated_at = now() WHERE id = 1', p_flag) USING p_enabled, v_admin;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FLAG', p_flag, jsonb_build_object('enabled', p_enabled, 'note', trim(p_note)));
  RETURN jsonb_build_object('flag', p_flag, 'enabled', p_enabled);
END;
$$;

-- Same as before, plus the contribution.
CREATE OR REPLACE FUNCTION public.repeat_ride(p_ride_id UUID, p_departures TIMESTAMPTZ[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_at TIMESTAMPTZ; v_id UUID; v_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL OR NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status IN ('DRAFT', 'CANCELLED') THEN RAISE EXCEPTION 'INVALID_STATUS: Publish this ride before you repeat it' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(cardinality(p_departures), 0) NOT BETWEEN 1 AND 14 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose 1 to 14 dates' USING ERRCODE = 'P0001'; END IF;
  FOREACH v_at IN ARRAY p_departures LOOP
    IF v_at IS NULL OR v_at > now() + interval '60 days' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Dates must be within 60 days' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, pickup_city, pickup_state,
      destination_name, destination_address, destination_lat, destination_lon, destination_city, destination_state,
      departure_at, estimated_arrival_at, route_distance_meters, route_duration_seconds, existing_occupants, seats_offered,
      waiting_time_minutes, max_detour_meters, luggage_allowance, helmet_available, notes, visibility,
      instant_booking, ac_available, smoking_allowed, pets_allowed, contribution_paise)
    VALUES (v_uid, v_r.vehicle_id, v_r.pickup_name, v_r.pickup_address, v_r.pickup_lat, v_r.pickup_lon, v_r.pickup_city, v_r.pickup_state,
      v_r.destination_name, v_r.destination_address, v_r.destination_lat, v_r.destination_lon, v_r.destination_city, v_r.destination_state,
      v_at, v_at + make_interval(secs => v_r.route_duration_seconds), v_r.route_distance_meters, v_r.route_duration_seconds, v_r.existing_occupants, v_r.seats_offered,
      v_r.waiting_time_minutes, v_r.max_detour_meters, v_r.luggage_allowance, v_r.helmet_available, v_r.notes, v_r.visibility,
      v_r.instant_booking, v_r.ac_available, v_r.smoking_allowed, v_r.pets_allowed, v_r.contribution_paise)
    RETURNING id INTO v_id;
    INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
    SELECT v_id, route_line, is_provisional FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
    PERFORM public.publish_ride(v_id);
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('created', v_count);
END;
$$;

-- 7. Grants ------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  private.ride_contribution_cap(UUID, INTEGER), private.ride_payments_on(), private.guard_ride_contribution(), private.price_ride_booking(),
  private.require_paid_before_start(), private.ride_payment_state_for(TEXT), private.settle_ride_payment()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  public.reserve_ride_payment(UUID, UUID), public.record_ride_payment(TEXT, TEXT, BIGINT, TEXT, TEXT, TIMESTAMPTZ), public.record_ride_refund(TEXT, BIGINT)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.reserve_ride_payment(UUID, UUID), public.record_ride_payment(TEXT, TEXT, BIGINT, TEXT, TEXT, TIMESTAMPTZ), public.record_ride_refund(TEXT, BIGINT)
TO service_role;

REVOKE ALL ON FUNCTION
  public.save_ride_payout_account(TEXT, TEXT), public.set_ride_contribution(UUID, INTEGER), public.get_ride_contributions(UUID[]),
  public.get_ride_booking_payment(UUID), public.get_ride_admin_payments(TEXT, INTEGER), public.get_ride_payment_gateway_id(UUID),
  public.resolve_ride_payment(UUID, TEXT, TEXT), public.mark_ride_payout_done(UUID, TEXT, INTEGER, TEXT),
  public.set_ride_contribution_rates(INTEGER, INTEGER, TEXT)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.save_ride_payout_account(TEXT, TEXT), public.set_ride_contribution(UUID, INTEGER), public.get_ride_contributions(UUID[]),
  public.get_ride_booking_payment(UUID), public.get_ride_admin_payments(TEXT, INTEGER), public.get_ride_payment_gateway_id(UUID),
  public.resolve_ride_payment(UUID, TEXT, TEXT), public.mark_ride_payout_done(UUID, TEXT, INTEGER, TEXT),
  public.set_ride_contribution_rates(INTEGER, INTEGER, TEXT)
TO authenticated;
