-- A third way to pay for a shared ride, next to "before" and "after": "direct".
-- The passenger pays only the fee of the platform in the app, before the ride. Without it there is no start code.
-- After the ride the passenger pays the driver's share straight to the driver's UPI ID, and the driver confirms that it arrived.
-- The platform never holds the driver's share, so nothing has to be settled. No bank tells the website about a direct payment: what it shows is what the two people said.
-- Bookings that exist keep the rule they were made with. Nothing is switched on here: a Super Admin chooses the way in Settings.

------------------------------------------------------------------ 1. columns
ALTER TABLE public.ride_feature_flags DROP CONSTRAINT ride_feature_flags_payment_timing_check, ADD CONSTRAINT ride_feature_flags_payment_timing_check CHECK (payment_timing IN ('before', 'after', 'direct'));
ALTER TABLE public.ride_bookings DROP CONSTRAINT ride_bookings_payment_timing_check, ADD CONSTRAINT ride_bookings_payment_timing_check CHECK (payment_timing IN ('before', 'after', 'direct')),
  ADD COLUMN share_sent_at TIMESTAMPTZ, ADD COLUMN share_received_at TIMESTAMPTZ;
-- fee_kept: the ride took place and the payment was only the fee, so there is nothing to send to anybody.
ALTER TABLE public.ride_payments DROP CONSTRAINT ride_payments_state_check, ADD CONSTRAINT ride_payments_state_check CHECK (state IN ('creating', 'ready', 'paid', 'on_hold', 'payout_due', 'payout_done', 'fee_kept', 'refund_due', 'refunded')),
  DROP CONSTRAINT ride_payments_fee_below_amount, ADD CONSTRAINT ride_payments_fee_within_amount CHECK (fee_paise BETWEEN 0 AND amount_paise);
-- Until now a driver was told that only a reviewer opens the UPI ID. Passengers see it only after the driver has agreed to that.
ALTER TABLE public.ride_payout_accounts ADD COLUMN shown_to_passengers_at TIMESTAMPTZ;

------------------------------------------------------------------ 2. the rules
-- How passengers of this driver pay. Without the driver's consent the money goes through the platform as before.
CREATE FUNCTION private.ride_timing(p_driver UUID) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN f.payment_timing = 'direct' AND NOT EXISTS (SELECT 1 FROM public.ride_payout_accounts a WHERE a.user_id = p_driver AND a.shown_to_passengers_at IS NOT NULL) THEN 'before' ELSE f.payment_timing END
  FROM public.ride_feature_flags f WHERE f.id = 1
$$;
-- What the passenger pays in the app.
CREATE FUNCTION private.ride_app_total(b public.ride_bookings) RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN b.payment_timing = 'direct' THEN 0 ELSE b.contribution_paise END + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise
$$;
-- NULL: no direct share is due. Else 'due', 'sent' (the passenger says so) or 'received' (the driver says so).
CREATE FUNCTION private.ride_share_state(b public.ride_bookings) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN b.payment_timing <> 'direct' OR b.status <> 'COMPLETED' OR b.contribution_paise = 0
      OR NOT (private.ride_app_total(b) < 100 OR EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id AND p.state = 'fee_kept')) THEN NULL
    WHEN b.share_received_at IS NOT NULL THEN 'received' WHEN b.share_sent_at IS NOT NULL THEN 'sent' ELSE 'due' END
$$;
CREATE FUNCTION private.ride_payment_state_for(p_booking_status TEXT, p_timing TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_timing = 'direct' AND p_booking_status = 'COMPLETED' THEN 'fee_kept' ELSE private.ride_payment_state_for(p_booking_status) END
$$;

-- Small changes in long functions. It stops when a function no longer holds the text it should change.
CREATE FUNCTION private.edit_function(p_name TEXT, VARIADIC p_pairs TEXT[]) RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v TEXT := pg_catalog.pg_get_functiondef(p_name::regprocedure); v_new TEXT; i INTEGER;
BEGIN
  FOR i IN 1 .. array_length(p_pairs, 1) BY 2 LOOP
    v_new := replace(v, p_pairs[i], p_pairs[i + 1]);
    IF v_new = v THEN RAISE EXCEPTION '% has changed, look at it again: %', p_name, p_pairs[i]; END IF;
    v := v_new;
  END LOOP;
  EXECUTE v;
END $$;

DO $$
DECLARE v_total TEXT := 'b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise';
BEGIN
  -- Booking: the price is fixed at once, as with "before", so that both people know the exact amount.
  PERFORM private.edit_function('private.price_ride_booking()',
    'SELECT payment_timing INTO NEW.payment_timing FROM public.ride_feature_flags WHERE id = 1;', 'NEW.payment_timing := private.ride_timing(v_r.rider_id);', 'NEW.payment_timing = ''before''', 'NEW.payment_timing <> ''after''');
  PERFORM private.edit_function('private.coupon_booking(uuid)', 'CASE r.payment_timing WHEN ''before'' THEN', 'CASE WHEN r.payment_timing <> ''after'' THEN');
  PERFORM private.edit_function('private.require_paid_before_start()', 'b.payment_timing = ''before''', 'b.payment_timing <> ''after'' AND private.ride_app_total(b) >= 100',
    'Pay your share of the petrol and toll to get the start code', 'Pay on the booking page to get the start code');

  -- Payment: only the fee.
  PERFORM private.edit_function('public.reserve_ride_payment(uuid, uuid)',
    'v_b.contribution_paise < 100 OR NOT (CASE v_b.payment_timing WHEN ''before'' THEN', 'v_b.contribution_paise < 100 OR private.ride_app_total(v_b) < 100 OR NOT (CASE WHEN v_b.payment_timing <> ''after'' THEN',
    'CASE v_b.payment_timing WHEN ''before'' THEN ''This', 'CASE WHEN v_b.payment_timing <> ''after'' THEN ''This',
    'v_b.contribution_paise + v_b.platform_fee_paise + v_b.transaction_fee_paise + v_b.tax_paise,', 'private.ride_app_total(v_b),');
  PERFORM private.edit_function('public.record_ride_payment(text, text, bigint, text, text, timestamp with time zone, bigint)',
    'private.ride_payment_state_for(v_b.status)', 'private.ride_payment_state_for(v_b.status, v_b.payment_timing)',
    '''Your ride '' || v_b.booking_reference || '' is paid. Thank you.''', 'CASE WHEN v_b.payment_timing = ''direct'' THEN ''The fee for '' || v_b.booking_reference || '' is paid. After the ride you pay '' || private.rupees_text(v_b.contribution_paise) || '' to your driver by UPI.'' ELSE ''Your ride '' || v_b.booking_reference || '' is paid. Thank you.'' END',
    '''The share for '' || v_b.booking_reference || '' is paid. '' ||', 'CASE WHEN v_b.payment_timing = ''direct'' THEN ''The fee for '' || v_b.booking_reference || '' is paid. The passenger pays your share of '' || private.rupees_text(v_b.contribution_paise) || '' to you by UPI after the ride.'' ELSE ''The share for '' || v_b.booking_reference || '' is paid. '' ||',
    'ELSE ''Yaarido is checking the booking first.'' END', 'ELSE ''Yaarido is checking the booking first.'' END END');
  PERFORM private.edit_function('private.settle_ride_payment()', 'private.ride_payment_state_for(NEW.status)', 'private.ride_payment_state_for(NEW.status, NEW.payment_timing)', E'  RETURN NULL;\nEND;', $x$  IF NEW.status = 'COMPLETED' AND private.ride_share_state(NEW) = 'due' THEN
    PERFORM private.ride_notify(NEW.passenger_id, 'PAYMENT_DUE', 'Pay your driver', 'Please pay ' || private.rupees_text(NEW.contribution_paise) || ' to your driver by UPI for ' || NEW.booking_reference || '. The UPI ID is on your booking page.', '/customer/ridemate/bookings/' || NEW.id, 'pay:' || NEW.id);
  END IF;
  RETURN NULL;
END;$x$);
  PERFORM private.edit_function('public.resolve_ride_payment(uuid, text, text)',
    'p_state IN (''payout_due'', ''refund_due'')) OR (v_p.state = ''payout_due'' AND', 'p_state IN (CASE WHEN (SELECT b.payment_timing FROM public.ride_bookings b WHERE b.id = v_p.booking_id) = ''direct'' THEN ''fee_kept'' ELSE ''payout_due'' END, ''refund_due'')) OR (v_p.state IN (''payout_due'', ''fee_kept'') AND');
  PERFORM private.edit_function('private.ride_payable_paise(public.ride_payments)', '''payout_done'', ''on_hold''', '''payout_done'', ''fee_kept'', ''on_hold''');

  -- What people see.
  PERFORM private.edit_function('public.get_ride_booking_payment(uuid)', '''paid_at'', p.paid_at,', '''paid_at'', p.paid_at, ''share_state'', private.ride_share_state(b), ''share_received_at'', b.share_received_at,', v_total || ',', 'private.ride_app_total(b),');
  PERFORM private.edit_function('public.get_ride_contributions(uuid[])', '(SELECT f.payment_timing FROM public.ride_feature_flags f WHERE f.id = 1)', 'private.ride_timing(r.rider_id)');
  PERFORM private.edit_function('public.get_my_ride_payments(text)', '''share_paise'', b.contribution_paise, ''paid_at'', p.paid_at)', '''share_paise'', b.contribution_paise, ''paid_at'', p.paid_at, ''timing'', b.payment_timing, ''share_state'', private.ride_share_state(b), ''share_received_at'', b.share_received_at)',
    '''payout_paise'', p.payout_paise, ''payout_at'', p.payout_at,', '''payout_paise'', CASE WHEN private.ride_share_state(b) = ''received'' THEN b.contribution_paise ELSE p.payout_paise END, ''payout_at'', coalesce(p.payout_at, b.share_received_at),', v_total, 'private.ride_app_total(b)',
    '(b.status = ''COMPLETED'' OR p.state', '((b.status = ''COMPLETED'' AND (b.payment_timing <> ''direct'' OR private.ride_share_state(b) IS NOT NULL)) OR p.state');
  PERFORM private.edit_function('private.ride_notice_facts(text, uuid)', '''payment_id'', p.gateway_payment_id,', '''payment_id'', p.gateway_payment_id, ''direct'', b.payment_timing = ''direct'',');

  -- What reviewers see.
  PERFORM private.edit_function('private.ride_settlements(text, date, date, text)', '''discount_paise'', (s.b).discount_paise,', '''discount_paise'', (s.b).discount_paise, ''direct_paise'', CASE WHEN (s.b).payment_timing = ''direct'' THEN (s.b).contribution_paise END, ''share_state'', private.ride_share_state(s.b),');
  PERFORM private.edit_function('public.get_ride_settlements(text, date, date, text, integer)', 'IN (''payout_due'', ''payout_done'')', 'IN (''payout_due'', ''payout_done'', ''fee_kept'')');
  PERFORM private.edit_function('public.get_ride_accounts(date, date, boolean)', 'x.state IN (''payout_due'', ''payout_done'') AS earned', 'x.state IN (''payout_due'', ''payout_done'', ''fee_kept'') AS earned');
  PERFORM private.edit_function('private.ride_erasure_blocks(uuid)', 'NOT IN (''payout_done'', ''refunded'')', 'NOT IN (''payout_done'', ''fee_kept'', ''refunded'')');
  PERFORM private.edit_function('public.expire_outdated_rides()', '''ready'', ''payout_done'', ''refunded''', '''ready'', ''payout_done'', ''fee_kept'', ''refunded''');
  PERFORM private.edit_function('public.set_ride_payment_timing(text, text)', 'NOT IN (''before'', ''after'')', 'NOT IN (''before'', ''after'', ''direct'')', 'Choose before or after the ride', 'Choose one of the ways to pay');

  -- A driver who has not agreed yet is asked before the next ride with a share.
  PERFORM private.edit_function('public.set_ride_contribution(uuid, integer)', E'    END IF;\n  END IF;\n  UPDATE', $x$    END IF;
    IF EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND payment_timing = 'direct') AND private.ride_timing(auth.uid()) <> 'direct' THEN
      RAISE EXCEPTION 'PAYOUT_REQUIRED: Confirm that your passengers may see your UPI ID, because they pay you directly' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE$x$);
END $$;
DROP FUNCTION private.edit_function(TEXT, TEXT[]);

DROP TRIGGER ride_booking_offer ON public.ride_bookings;
CREATE TRIGGER ride_booking_offer BEFORE UPDATE OF status ON public.ride_bookings FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.contribution_paise > 0 AND NEW.status = CASE WHEN NEW.payment_timing <> 'after' THEN 'CONFIRMED' ELSE 'COMPLETED' END) EXECUTE FUNCTION private.offer_on_ride();

-- Reminders and the limit for unpaid rides count a share that the passenger has not sent. "Sent" is enough: the driver can say that nothing came.
CREATE OR REPLACE FUNCTION private.ride_unpaid(p_user UUID, p_days INTEGER) RETURNS TABLE (booking_id UUID, passenger_id UUID, total_paise BIGINT, completed_at TIMESTAMPTZ) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT b.id, b.passenger_id, (CASE WHEN b.payment_timing = 'direct' THEN b.contribution_paise ELSE private.ride_app_total(b) END)::bigint, b.completed_at FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
  WHERE b.status = 'COMPLETED' AND b.payment_timing IN ('after', 'direct') AND b.contribution_paise > 0 AND (p_user IS NULL OR b.passenger_id = p_user) AND b.completed_at < now() - make_interval(days => p_days)
    AND private.ride_payments_open(b.passenger_id, r.payment_mode) AND NOT private.ride_disputed(b.id)
    AND CASE b.payment_timing WHEN 'direct' THEN coalesce(private.ride_share_state(b) = 'due', false) ELSE NOT EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id AND p.state NOT IN ('creating', 'ready')) END;
END $$;
CREATE OR REPLACE FUNCTION private.remind_ride_payments() RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FILTER (WHERE private.ride_notify(d.passenger_id, 'PAYMENT_DUE', CASE WHEN d.direct THEN 'Your driver is not paid yet' ELSE 'Your ride is not paid yet' END,
      'Please pay ' || private.rupees_text(d.total) || CASE WHEN d.direct THEN ' to your driver by UPI for ' || d.booking_reference || '. The UPI ID is on your booking page.' ELSE ' for ' || d.booking_reference || ' on your booking page.' END
        || ' If something was wrong with the ride, question the booking there.', '/customer/ridemate/bookings/' || d.id, 'pay' || d.stage || ':' || d.id))::integer
  FROM (SELECT b.id, b.passenger_id, b.booking_reference, u.total_paise AS total, b.payment_timing = 'direct' AS direct,
      CASE WHEN b.completed_at < now() - interval '7 days' THEN 7 WHEN b.completed_at < now() - interval '3 days' THEN 3 ELSE 1 END AS stage
    FROM private.ride_unpaid(NULL, 1) u JOIN public.ride_bookings b ON b.id = u.booking_id WHERE b.completed_at >= now() - interval '30 days') d;
$$;

------------------------------------------------------------------ 3. what the two people do
INSERT INTO private.ride_notice_kinds (event_type, topic, essential, email, push) VALUES ('SHARE_SENT', 'money', true, true, true), ('SHARE_RECEIVED', 'money', true, true, true), ('SHARE_NOT_RECEIVED', 'money', true, true, true);

CREATE FUNCTION public.show_ride_upi_to_passengers(p_on BOOLEAN) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old TIMESTAMPTZ;
BEGIN
  SELECT shown_to_passengers_at INTO v_old FROM public.ride_payout_accounts WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PAYOUT_REQUIRED: Save your UPI ID first' USING ERRCODE = 'P0001'; END IF;
  IF p_on IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say yes or no' USING ERRCODE = 'P0001'; END IF;
  IF p_on IS DISTINCT FROM (v_old IS NOT NULL) THEN
    UPDATE public.ride_payout_accounts SET shown_to_passengers_at = CASE WHEN p_on THEN now() END WHERE user_id = auth.uid();
    PERFORM private.ride_audit(auth.uid(), 'SHOW_UPI_TO_PASSENGERS', 'ride_payout_accounts', auth.uid(), 'payout_account', (v_old IS NOT NULL)::text, p_on::text, NULL);
  END IF;
  RETURN jsonb_build_object('shown', p_on);
END $$;

-- The sealed UPI ID for the passenger who has to pay, and for the driver's own QR code. The Edge Function opens the seal.
-- In the Sandbox no UPI ID leaves the database, so that nobody sends real money for a test.
CREATE FUNCTION public.open_ride_share_upi(p_booking_id UUID) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_a public.ride_payout_accounts%ROWTYPE; v JSONB;
BEGIN
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = p_booking_id;
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF auth.uid() IS NULL OR v_b.id IS NULL OR auth.uid() NOT IN (v_b.passenger_id, v_r.rider_id) THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(private.ride_share_state(v_b), '') NOT IN ('due', 'sent') THEN RAISE EXCEPTION 'INVALID_STATUS: Nothing has to be paid to the driver now' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_a FROM public.ride_payout_accounts WHERE user_id = v_r.rider_id;
  IF v_a.shown_to_passengers_at IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: The driver does not show a UPI ID at the moment. Write to them in the chat' USING ERRCODE = 'P0001'; END IF;
  v := jsonb_build_object('paise', v_b.contribution_paise, 'name', v_a.account_name, 'reference', v_b.booking_reference, 'test', v_r.payment_mode = 'test');
  RETURN CASE WHEN v_r.payment_mode = 'test' THEN v ELSE v || jsonb_build_object('sealed', v_a.upi_id, 'owner', v_r.rider_id) END;
END $$;

CREATE FUNCTION public.mark_ride_share_sent(p_booking_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE;
BEGIN
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
  IF v_b.id IS NULL OR v_b.passenger_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF private.ride_share_state(v_b) IN ('sent', 'received') THEN RETURN jsonb_build_object('share_state', private.ride_share_state(v_b)); END IF;
  IF private.ride_share_state(v_b) IS NULL THEN RAISE EXCEPTION 'INVALID_STATUS: Nothing has to be paid to the driver now' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_bookings SET share_sent_at = now() WHERE id = p_booking_id;
  PERFORM private.ride_notify((SELECT rider_id FROM public.rides WHERE id = v_b.ride_id), 'SHARE_SENT', 'Did the money arrive?', 'Your passenger says that ' || private.rupees_text(v_b.contribution_paise) || ' for ' || v_b.booking_reference || ' was sent to your UPI ID. Look in your bank or UPI app, then answer on the booking page.',
    '/customer/ridemate/bookings/' || p_booking_id, 'share-sent:' || p_booking_id || ':' || (now() AT TIME ZONE 'Asia/Kolkata')::date);
  RETURN jsonb_build_object('share_state', 'sent');
END $$;

CREATE FUNCTION public.answer_ride_share(p_booking_id UUID, p_received BOOLEAN) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_link TEXT := '/customer/ridemate/bookings/' || p_booking_id;
BEGIN
  SELECT b.* INTO v_b FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = p_booking_id AND r.rider_id = auth.uid() FOR UPDATE OF b;
  IF v_b.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF p_received IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say yes or no' USING ERRCODE = 'P0001'; END IF;
  IF private.ride_share_state(v_b) = 'received' AND p_received THEN RETURN jsonb_build_object('share_state', 'received'); END IF;
  IF coalesce(private.ride_share_state(v_b), '') NOT IN ('due', 'sent') OR (NOT p_received AND v_b.share_sent_at IS NULL) THEN RAISE EXCEPTION 'INVALID_STATUS: This cannot be changed any more' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_bookings SET share_received_at = CASE WHEN p_received THEN now() END, share_sent_at = CASE WHEN p_received THEN coalesce(share_sent_at, now()) END WHERE id = p_booking_id;
  IF p_received THEN
    PERFORM private.ride_notify(v_b.passenger_id, 'SHARE_RECEIVED', 'Your driver has the money', 'Your driver confirmed ' || private.rupees_text(v_b.contribution_paise) || ' for ' || v_b.booking_reference || '. Nothing is open for this ride.', v_link, 'share-received:' || p_booking_id);
  ELSE
    PERFORM private.ride_notify(v_b.passenger_id, 'SHARE_NOT_RECEIVED', 'The money has not arrived', 'Your driver cannot find ' || private.rupees_text(v_b.contribution_paise) || ' for ' || v_b.booking_reference || '. Check your UPI app before you pay again. If it shows the payment as done, send the driver its reference in the chat or question the booking.', v_link,
      'share-missing:' || p_booking_id || ':' || (now() AT TIME ZONE 'Asia/Kolkata')::date);
  END IF;
  RETURN jsonb_build_object('share_state', CASE WHEN p_received THEN 'received' ELSE 'due' END);
END $$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['private.ride_timing(uuid)', 'private.ride_app_total(public.ride_bookings)', 'private.ride_share_state(public.ride_bookings)', 'private.ride_payment_state_for(text, text)'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated'; END LOOP;
  FOREACH f IN ARRAY ARRAY['show_ride_upi_to_passengers(boolean)', 'open_ride_share_upi(uuid)', 'mark_ride_share_sent(uuid)', 'answer_ride_share(uuid, boolean)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || f || ' FROM PUBLIC, anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || f || ' TO authenticated'; END LOOP;
END $$;
