-- RideMate: YatraSetu's platform fee on top of the petrol and toll share, and opening many states at once.
-- Nothing is charged while payments_enabled is off. No setting is switched on and no state is opened here.
-- The driver's share and its limit do not change: the passenger pays share + platform fee + transaction fee.

-- 1. Rates, and what each ride, booking and payment was agreed at ------------------------------------
ALTER TABLE public.ride_feature_flags
  ADD COLUMN car_fee_percent NUMERIC(4, 1) NOT NULL DEFAULT 20 CHECK (car_fee_percent BETWEEN 0 AND 30),
  ADD COLUMN two_wheeler_fee_percent NUMERIC(4, 1) NOT NULL DEFAULT 8 CHECK (two_wheeler_fee_percent BETWEEN 0 AND 30),
  ADD COLUMN transaction_fee_paise INTEGER NOT NULL DEFAULT 200 CHECK (transaction_fee_paise BETWEEN 0 AND 2000);
-- Fixed when the ride is published, so a later change never touches what passengers already see.
ALTER TABLE public.rides
  ADD COLUMN platform_fee_percent NUMERIC(4, 1) NOT NULL DEFAULT 0 CHECK (platform_fee_percent BETWEEN 0 AND 30),
  ADD COLUMN transaction_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (transaction_fee_paise BETWEEN 0 AND 2000);
ALTER TABLE public.ride_bookings
  ADD COLUMN platform_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee_paise >= 0),
  ADD COLUMN transaction_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (transaction_fee_paise >= 0);
-- amount_paise stays what the passenger pays in total. fee_paise is the part that is not the driver's.
ALTER TABLE public.ride_payments ADD COLUMN fee_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.ride_payments ADD CONSTRAINT ride_payments_fee_below_amount CHECK (fee_paise >= 0 AND fee_paise < amount_paise);

-- 2. Fixing the fee ------------------------------------------------------------------------------------
-- Same as before, plus the fee when a ride is published.
CREATE OR REPLACE FUNCTION private.guard_ride_contribution()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cap INTEGER;
BEGIN
  IF OLD.status = 'DRAFT' THEN
    PERFORM private.require_ride_flag('payments_enabled');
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
$$;

-- Same as before, plus the fee. The transaction fee is charged once per booking, not per seat.
CREATE OR REPLACE FUNCTION private.price_ride_booking()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = NEW.ride_id;
  NEW.contribution_paise := 0; NEW.platform_fee_paise := 0; NEW.transaction_fee_paise := 0;
  IF v_r.contribution_paise > 0 THEN
    PERFORM private.require_ride_flag('payments_enabled');
    NEW.contribution_paise := greatest(100, floor(v_r.contribution_paise * NEW.seats * (NEW.to_fraction - NEW.from_fraction) / 100)::integer * 100);
    NEW.platform_fee_paise := round(NEW.contribution_paise * v_r.platform_fee_percent / 100)::integer;
    NEW.transaction_fee_paise := v_r.transaction_fee_paise;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Paying ----------------------------------------------------------------------------------------------
-- Same as before, but the amount includes the fee.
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
  IF v_b.status NOT IN ('CONFIRMED', 'DRIVER_ARRIVED') OR v_b.contribution_paise < 100 THEN
    RAISE EXCEPTION 'INVALID_STATUS: This booking cannot be paid now' USING ERRCODE = 'P0001';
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

CREATE FUNCTION private.rupees_text(p_paise BIGINT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT '₹' || CASE WHEN p_paise % 100 = 0 THEN (p_paise / 100)::text ELSE trim(to_char(p_paise / 100.0, 'FM9999990.00')) END;
$$;

-- Same as before, but the notice shows paise when there are any.
CREATE OR REPLACE FUNCTION public.record_ride_refund(p_payment_id TEXT, p_refunded_paise BIGINT)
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
  PERFORM private.ride_notify(v_p.passenger_id, 'RIDE_REFUNDED', 'Refund sent', private.rupees_text(p_refunded_paise) || ' was refunded to your original payment method.');
END;
$$;

-- 4. What members see ------------------------------------------------------------------------------------
-- Per seat for the whole route: the driver's share and the platform fee. The transaction fee is once per booking.
CREATE OR REPLACE FUNCTION public.get_ride_contributions(p_ride_ids UUID[])
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(r.id, jsonb_build_object('share_paise', r.contribution_paise,
      'fee_paise', ceil(r.contribution_paise * r.platform_fee_percent / 100)::integer, 'transaction_paise', r.transaction_fee_paise)), '{}'::jsonb)
  FROM public.rides r
  WHERE r.id = ANY (p_ride_ids[1:50]) AND r.contribution_paise > 0
    AND (r.rider_id = auth.uid() OR (r.status = 'PUBLISHED' AND private.ride_access_allowed() AND NOT private.ride_blocked(auth.uid(), r.rider_id)));
$$;

-- The passenger sees what they pay and how it is made up. The driver sees only their own share.
CREATE OR REPLACE FUNCTION public.get_ride_booking_payment(p_booking_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('share_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_on(),
      'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0))
    || CASE WHEN b.passenger_id = auth.uid()
      THEN jsonb_build_object('amount_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise,
        'platform_fee_paise', b.platform_fee_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'payout_utr', NULL)
      ELSE jsonb_build_object('amount_paise', b.contribution_paise, 'payout_utr', p.payout_utr) END
  FROM public.ride_bookings b LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  WHERE b.id = p_booking_id AND private.is_ride_booking_party(p_booking_id);
$$;

-- 5. Administration --------------------------------------------------------------------------------------
-- What is still to be moved: the driver's part of a payout, or everything that is left of a refund.
CREATE FUNCTION private.ride_payable_paise(p public.ride_payments)
RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT greatest(0, p.amount_paise - p.refunded_paise - CASE WHEN p.state IN ('payout_due', 'payout_done', 'on_hold') THEN p.fee_paise ELSE 0 END);
$$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_payments(p_state TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', p.id, 'state', p.state, 'amount_paise', p.amount_paise, 'fee_paise', p.fee_paise, 'refunded_paise', p.refunded_paise,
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
$$;

-- Same as before, but the driver gets the amount without the fee.
CREATE OR REPLACE FUNCTION public.mark_ride_payout_done(p_payment_id UUID, p_utr TEXT, p_paise INTEGER, p_upi TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_p public.ride_payments%ROWTYPE; v_utr TEXT := upper(trim(coalesce(p_utr, '')));
BEGIN
  IF v_utr !~ '^[A-Z0-9]{8,30}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the UTR of the transfer' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_admin = v_p.driver_id THEN RAISE EXCEPTION 'FORBIDDEN: Another reviewer must record your payout' USING ERRCODE = 'P0001'; END IF;
  IF v_p.state <> 'payout_due' THEN RAISE EXCEPTION 'INVALID_STATUS: No payout is due' USING ERRCODE = 'P0001'; END IF;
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
$$;

CREATE FUNCTION public.set_ride_platform_fee(p_car NUMERIC, p_two_wheeler NUMERIC, p_transaction_paise INTEGER, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_transaction_paise IS NULL
    OR p_car NOT BETWEEN 0 AND 30 OR p_two_wheeler NOT BETWEEN 0 AND 30 OR p_transaction_paise NOT BETWEEN 0 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 30 percent, and a transaction fee of ₹0 to ₹20' USING ERRCODE = 'P0001';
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
$$;

-- Many states with one decision. All of them change or none, and each one gets its own audit entry.
CREATE FUNCTION public.set_ride_regions(p_states TEXT[], p_enabled BOOLEAN, p_motorcycle BOOLEAN, p_scooter BOOLEAN, p_car BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state TEXT;
BEGIN
  PERFORM private.require_ride_admin();
  IF coalesce(cardinality(p_states), 0) NOT BETWEEN 1 AND 40 OR EXISTS (SELECT 1 FROM unnest(p_states) s WHERE length(trim(coalesce(s, ''))) < 3) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Choose at least one state' USING ERRCODE = 'P0001';
  END IF;
  FOREACH v_state IN ARRAY p_states LOOP
    PERFORM public.set_ride_region(v_state, p_enabled, p_motorcycle, p_scooter, p_car, p_note);
  END LOOP;
  RETURN jsonb_build_object('states', cardinality(p_states), 'enabled', p_enabled);
END;
$$;

-- 6. Grants ----------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.ride_payable_paise(public.ride_payments), private.rupees_text(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_ride_platform_fee(NUMERIC, NUMERIC, INTEGER, TEXT), public.set_ride_regions(TEXT[], BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ride_platform_fee(NUMERIC, NUMERIC, INTEGER, TEXT), public.set_ride_regions(TEXT[], BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT) TO authenticated;
