-- Settlements with search and export, transfers that came back, one overview of all services, warnings for the monthly
-- map quota, and the choice between the roads the map service itself offers. Nothing here moves money or changes a payment that exists.

------------------------------------------------------------------ 1. transfers that came back
-- A bank can return a transfer. The payment is then due again, and the old UTR stays on record and can never be used twice.
CREATE TABLE public.ride_payout_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.ride_payments(id),
  utr TEXT NOT NULL UNIQUE,
  paise INTEGER NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL,
  sent_by UUID REFERENCES auth.users(id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 5 AND 500),
  noted_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ride_payout_returns_payment ON public.ride_payout_returns (payment_id);
ALTER TABLE public.ride_payout_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_payout_returns FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.refuse_returned_utr() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ride_payout_returns WHERE utr = NEW.payout_utr) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This UTR belongs to a transfer that came back' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER refuse_returned_utr BEFORE UPDATE OF payout_utr ON public.ride_payments FOR EACH ROW WHEN (NEW.payout_utr IS NOT NULL AND NEW.payout_utr IS DISTINCT FROM OLD.payout_utr) EXECUTE FUNCTION private.refuse_returned_utr();

CREATE FUNCTION public.return_ride_payout(p_payment_id UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v_p public.ride_payments%ROWTYPE; v_why TEXT := trim(coalesce(p_reason, ''));
BEGIN
  IF length(v_why) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write what the bank said' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Payment not found' USING ERRCODE = 'P0001'; END IF;
  IF v_p.state <> 'payout_done' THEN RAISE EXCEPTION 'INVALID_STATUS: Nothing was recorded as sent' USING ERRCODE = 'P0001'; END IF;
  IF v_me = v_p.driver_id THEN RAISE EXCEPTION 'FORBIDDEN: Another Super Admin must do this for your own payment' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_payout_returns (payment_id, utr, paise, sent_at, sent_by, reason, noted_by) VALUES (v_p.id, v_p.payout_utr, v_p.payout_paise, v_p.payout_at, v_p.payout_by, v_why, v_me);
  UPDATE public.ride_payments SET state = 'payout_due', payout_utr = NULL, payout_upi = NULL, payout_upi_hint = NULL, payout_paise = NULL, payout_at = NULL, payout_by = NULL, updated_at = now() WHERE id = v_p.id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_me, 'PAYOUT_CAME_BACK', v_p.id::text, jsonb_build_object('utr', v_p.payout_utr, 'paise', v_p.payout_paise, 'reason', v_why));
  PERFORM private.ride_notify(v_p.driver_id, 'PAYOUT_SENT', 'A transfer came back', 'The bank returned ' || private.rupees_text(v_p.payout_paise) || ' (UTR ' || v_p.payout_utr || '). Please check your UPI ID. We send it again.', '/customer/ridemate/payments?as=driver', 'back:' || v_p.payout_utr);
  RETURN jsonb_build_object('id', v_p.id, 'state', 'payout_due');
END $$;

------------------------------------------------------------------ 2. settlements
-- One line for each payment of a ride. The day is the day of the transfer, or of the payment while nothing was sent.
CREATE FUNCTION private.ride_settlements(p_state TEXT, p_from DATE, p_to DATE, p_search TEXT) RETURNS TABLE (at TIMESTAMPTZ, waiting BOOLEAN, item JSONB) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH s AS (SELECT p, b, r, private.ride_disputed(b.id) AS disputed, private.ride_payable_paise(p) AS payable, coalesce(p.payout_at, p.paid_at, p.created_at) AS day_at
    FROM public.ride_payments p JOIN public.ride_bookings b ON b.id = p.booking_id JOIN public.rides r ON r.id = b.ride_id
    WHERE CASE coalesce(p_state, '') WHEN '' THEN p.state IN ('on_hold', 'payout_due', 'refund_due') WHEN 'all' THEN true WHEN 'checking' THEN p.state IN ('creating', 'ready')
      WHEN 'returned' THEN EXISTS (SELECT 1 FROM public.ride_payout_returns x WHERE x.payment_id = p.id) WHEN 'disputed' THEN p.state = 'on_hold' OR (p.state <> 'payout_done' AND private.ride_disputed(b.id)) ELSE p.state = p_state END)
  SELECT s.day_at, (s.p).state IN ('on_hold', 'payout_due', 'refund_due'), jsonb_build_object('id', (s.p).id, 'state', (s.p).state, 'test', (s.p).mode = 'test', 'disputed', s.disputed,
      'booking_id', (s.b).id, 'booking_reference', (s.b).booking_reference, 'booking_status', (s.b).status, 'status_reason', (s.b).status_reason, 'ride_reference', (s.r).ride_reference, 'departure_at', (s.r).departure_at,
      'passenger', pm.display_name, 'driver', dm.display_name, 'driver_id', (s.p).driver_id, 'driver_phone', dp.phone,
      'amount_paise', (s.p).amount_paise, 'share_paise', (s.p).amount_paise - (s.p).fee_paise, 'fee_paise', (s.p).fee_paise, 'platform_fee_paise', (s.b).platform_fee_paise, 'transaction_fee_paise', (s.b).transaction_fee_paise, 'tax_paise', (s.p).tax_paise,
      'discount_paise', (s.b).discount_paise, 'gateway_fee_paise', (s.p).gateway_fee_paise, 'refunded_paise', (s.p).refunded_paise, 'payable_paise', s.payable, 'gateway_payment_id', (s.p).gateway_payment_id, 'method', (s.p).method, 'paid_at', (s.p).paid_at,
      'payout_name', a.account_name, 'payout_upi', coalesce((s.p).payout_upi_hint, a.upi_hint, CASE WHEN a.user_id IS NOT NULL THEN 'saved' END),
      'payout_utr', (s.p).payout_utr, 'payout_paise', (s.p).payout_paise, 'payout_at', (s.p).payout_at, 'payout_admin', (SELECT full_name FROM public.profiles WHERE id = (s.p).payout_by),
      'returns', (SELECT coalesce(jsonb_agg(jsonb_build_object('utr', x.utr, 'paise', x.paise, 'sent_at', x.sent_at, 'reason', x.reason) ORDER BY x.created_at), '[]'::jsonb) FROM public.ride_payout_returns x WHERE x.payment_id = (s.p).id))
  FROM s LEFT JOIN public.ride_members pm ON pm.user_id = (s.p).passenger_id LEFT JOIN public.ride_members dm ON dm.user_id = (s.p).driver_id
    LEFT JOIN public.profiles dp ON dp.id = (s.p).driver_id LEFT JOIN public.ride_payout_accounts a ON a.user_id = (s.p).driver_id
  WHERE (p_from IS NULL OR s.day_at >= p_from::timestamp AT TIME ZONE 'Asia/Kolkata') AND (p_to IS NULL OR s.day_at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
    AND (coalesce(trim(p_search), '') = '' OR position(lower(trim(p_search)) IN lower(concat_ws(' ', (s.b).booking_reference, (s.r).ride_reference, dm.display_name, pm.display_name, (s.p).gateway_payment_id, (s.p).payout_utr,
      (SELECT string_agg(x.utr, ' ') FROM public.ride_payout_returns x WHERE x.payment_id = (s.p).id)))) > 0)
$$;
CREATE FUNCTION public.get_ride_settlements(p_state TEXT DEFAULT NULL, p_from DATE DEFAULT NULL, p_to DATE DEFAULT NULL, p_search TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN (WITH l AS MATERIALIZED (SELECT * FROM private.ride_settlements(p_state, p_from, p_to, p_search)), real AS (SELECT item FROM l WHERE NOT (item->>'test')::boolean)
    SELECT jsonb_build_object('super', private.is_ride_super_admin(), 'count', (SELECT count(*) FROM l),
      -- What waits comes first and the oldest of it on top; everything else from the newest.
      'rows', (SELECT coalesce(jsonb_agg(item ORDER BY o), '[]'::jsonb) FROM (SELECT item, row_number() OVER (ORDER BY waiting DESC, CASE WHEN waiting THEN at END, at DESC, item->>'id') AS o FROM l ORDER BY 2 LIMIT 30 OFFSET greatest(0, p_offset)) x),
      'totals', (SELECT jsonb_build_object('paid', coalesce(sum((item->>'amount_paise')::bigint) FILTER (WHERE item->>'gateway_payment_id' IS NOT NULL), 0), 'fees', coalesce(sum((item->>'platform_fee_paise')::bigint + (item->>'transaction_fee_paise')::bigint) FILTER (WHERE item->>'state' IN ('payout_due', 'payout_done')), 0),
        'refunded', coalesce(sum((item->>'refunded_paise')::bigint), 0), 'to_send', coalesce(sum((item->>'payable_paise')::bigint) FILTER (WHERE item->>'state' = 'payout_due'), 0), 'sent', coalesce(sum((item->>'payout_paise')::bigint), 0)) FROM real)));
END $$;
-- The same lines for a file. Who took them is written down.
CREATE FUNCTION public.export_ride_settlements(p_state TEXT DEFAULT NULL, p_from DATE DEFAULT NULL, p_to DATE DEFAULT NULL, p_search TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_admin(); v JSONB;
BEGIN
  SELECT coalesce(jsonb_agg(item - 'driver_phone' ORDER BY at DESC), '[]'::jsonb) INTO v FROM (SELECT * FROM private.ride_settlements(p_state, p_from, p_to, p_search) ORDER BY at DESC LIMIT 5000) x;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_me, 'EXPORT_SETTLEMENTS', 'ride_payments', jsonb_build_object('rows', jsonb_array_length(v), 'state', p_state, 'from', p_from, 'to', p_to, 'searched', coalesce(trim(p_search), '') <> ''));
  RETURN v;
END $$;

------------------------------------------------------------------ 3. the overview of all services
-- Money by the day it was paid, requests by the day they came in. Payments in test mode are left out. What a customer pays is
-- not revenue: the ticket price goes to the railway or airline and the fuel share to the driver, so both are shown apart.
CREATE FUNCTION public.get_control_numbers(p_from DATE, p_to DATE) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_a TIMESTAMPTZ; v_b TIMESTAMPTZ;
BEGIN
  PERFORM private.need_admin();
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 400 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose a first and a last day, at most 400 days apart' USING ERRCODE = 'P0001'; END IF;
  v_a := p_from::timestamp AT TIME ZONE 'Asia/Kolkata'; v_b := (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';
  RETURN (WITH
    paid AS MATERIALIZED ( -- every real payment, in paise
      SELECT b.travel_type AS service, coalesce(p.gateway_paid_at, p.verified_at, p.created_at) AS at, (p.amount * 100)::bigint AS gross,
        least((p.amount * 100)::bigint, greatest(p.gateway_refunded_paise, coalesce((SELECT sum(f.refund_amount * 100)::bigint FROM public.refunds f WHERE f.payment_id = p.id AND f.completed_at IS NOT NULL), 0))
          + coalesce((SELECT sum(c.approved_paise)::bigint FROM public.refund_cases c WHERE c.payment_id = p.id AND c.method = 'external' AND c.status = 'REFUNDED'), 0)) AS refunded,
        -- What the ticket cost: as entered with the ticket, or else the ticket price of the quotation. A cancelled booking without a ticket costs nothing.
        coalesce(t.cost, CASE WHEN t.n = 0 AND b.status IN ('cancelled', 'refunded', 'refund_processing') THEN 0 ELSE (q.amount * 100)::bigint END, 0) AS supplier, t.cost IS NULL AND NOT (t.n = 0 AND b.status IN ('cancelled', 'refunded', 'refund_processing')) AS guessed,
        coalesce((q.service_charge * 100)::bigint, 0) AS fee, 0::bigint AS tax, NULL::bigint AS gateway, coalesce((q.discount * 100)::bigint, 0) AS coupon
      FROM public.payments p JOIN public.bookings b ON b.id = p.booking_id LEFT JOIN public.quotations q ON q.id = p.quotation_id
        CROSS JOIN LATERAL (SELECT count(*) AS n, CASE WHEN count(*) > 0 AND count(*) = count(actual_ticket_cost) THEN (sum(actual_ticket_cost) * 100)::bigint END AS cost FROM public.tickets WHERE booking_id = b.id) t
      WHERE p.status = 'verified'
      UNION ALL
      SELECT 'RideMate', p.paid_at, p.amount_paise, p.refunded_paise, CASE WHEN p.state IN ('refund_due', 'refunded') THEN 0 ELSE p.amount_paise - p.fee_paise END, false,
        b.platform_fee_paise + b.transaction_fee_paise + coalesce(b.discount_paise, 0), p.tax_paise, p.gateway_fee_paise, coalesce(b.discount_paise, 0)
      FROM public.ride_payments p JOIN public.ride_bookings b ON b.id = p.booking_id WHERE p.gateway_payment_id IS NOT NULL AND p.mode = 'live'),
    span AS (SELECT * FROM paid WHERE at >= v_a AND at < v_b),
    asked AS (SELECT travel_type AS service, count(*) AS requests, count(*) FILTER (WHERE status = 'confirmed') AS confirmed, count(*) FILTER (WHERE status IN ('cancelled', 'refunded')) AS cancelled FROM public.bookings WHERE created_at >= v_a AND created_at < v_b GROUP BY 1
      UNION ALL SELECT 'RideMate', count(*), count(*) FILTER (WHERE status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'COMPLETED')), count(*) FILTER (WHERE status::text LIKE 'CANCELLED%') FROM public.ride_bookings WHERE created_at >= v_a AND created_at < v_b),
    money AS (SELECT service, count(*) AS payments, sum(gross) AS gross, sum(refunded) AS refunded, sum(supplier) AS supplier, count(*) FILTER (WHERE guessed) AS guessed, sum(fee) AS fee, sum(tax) AS tax, coalesce(sum(gateway), 0) AS gateway, count(*) FILTER (WHERE gateway IS NULL) AS gateway_unknown, sum(coupon) AS coupon,
        sum(gross - refunded - supplier - tax - coalesce(gateway, 0)) AS net FROM span GROUP BY 1)
    SELECT jsonb_build_object(
      'services', (SELECT jsonb_agg(jsonb_build_object('service', s, 'requests', coalesce(a.requests, 0), 'confirmed', coalesce(a.confirmed, 0), 'cancelled', coalesce(a.cancelled, 0), 'payments', coalesce(m.payments, 0), 'gross', coalesce(m.gross, 0), 'refunded', coalesce(m.refunded, 0), 'supplier', coalesce(m.supplier, 0),
          'guessed', coalesce(m.guessed, 0), 'fee', coalesce(m.fee, 0), 'tax', coalesce(m.tax, 0), 'gateway', coalesce(m.gateway, 0), 'gateway_unknown', coalesce(m.gateway_unknown, 0), 'coupon', coalesce(m.coupon, 0), 'net', coalesce(m.net, 0)) ORDER BY o)
        FROM unnest(ARRAY['Train', 'Flight', 'Bus', 'RideMate']) WITH ORDINALITY x(s, o) LEFT JOIN asked a ON a.service = s LEFT JOIN money m ON m.service = s),
      'days', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', day, 'gross', gross, 'payments', n) ORDER BY day), '[]'::jsonb) FROM (SELECT (at AT TIME ZONE 'Asia/Kolkata')::date AS day, sum(gross) AS gross, count(*) AS n FROM span GROUP BY 1) d),
      -- These do not follow the dates: they are open today.
      'now', (SELECT jsonb_build_object('new_requests', count(*) FILTER (WHERE status = 'request_submitted'), 'to_quote', count(*) FILTER (WHERE status = 'under_review'), 'quotes_open', count(*) FILTER (WHERE status = 'quotation_sent'),
          'unpaid', count(*) FILTER (WHERE status IN ('payment_pending', 'payment_rejected')), 'to_book', count(*) FILTER (WHERE status IN ('payment_verified', 'booking_in_progress'))) FROM public.bookings)
        || jsonb_build_object('to_book_paise', (SELECT coalesce(sum(q.amount * 100), 0)::bigint FROM public.bookings b JOIN public.payments p ON p.booking_id = b.id AND p.status = 'verified' JOIN public.quotations q ON q.id = p.quotation_id WHERE b.status IN ('payment_verified', 'booking_in_progress')),
          'refund_cases', (SELECT count(*) FROM public.refund_cases WHERE status NOT IN ('REJECTED', 'REFUNDED')), 'refund_cases_paise', (SELECT coalesce(sum(coalesce(approved_paise, requested_paise)), 0)::bigint FROM public.refund_cases WHERE status NOT IN ('REJECTED', 'REFUNDED')))
        || (SELECT jsonb_build_object('settlements', count(*) FILTER (WHERE state = 'payout_due'), 'settlements_paise', coalesce(sum(private.ride_payable_paise(p)) FILTER (WHERE state = 'payout_due'), 0), 'on_hold', count(*) FILTER (WHERE state = 'on_hold'),
          'ride_refunds', count(*) FILTER (WHERE state = 'refund_due'), 'ride_refunds_paise', coalesce(sum(amount_paise - refunded_paise) FILTER (WHERE state = 'refund_due'), 0)) FROM public.ride_payments p WHERE mode = 'live')
        || jsonb_build_object('reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW')))));
END $$;

------------------------------------------------------------------ 4. the monthly map quota
-- Ola Maps counts every kind of call for itself and starts again on the first of the month. The free number is what the price page listed in January 2027.
CREATE FUNCTION private.map_month() RETURNS TABLE (op TEXT, calls BIGINT, free INTEGER) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o, coalesce((SELECT sum(u.provider_calls) FROM private.geo_usage u WHERE u.op = o AND u.day >= date_trunc('month', now() AT TIME ZONE 'UTC')::date), 0)::bigint, 100000 FROM unnest(ARRAY['autocomplete', 'reverse', 'route']) o
$$;
-- Each step (70, 85 and 95 percent) is told once a month for each kind of call. The daily limit stays the safety stop.
CREATE FUNCTION private.warn_map_quota() RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FILTER (WHERE private.ride_notify(r.user_id, 'SYSTEM_ALERT', 'Map quota: ' || s.step || ' percent used', m.calls || ' of ' || m.free || ' free Ola Maps calls of this month are used for ' ||
      CASE m.op WHEN 'autocomplete' THEN 'address search' WHEN 'reverse' THEN 'addresses of points' ELSE 'road routes' END || '. Compare with your Ola Maps account.', '/admin/ridemate?section=maps', 'map:' || m.op || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM') || ':' || s.step))::integer
  FROM private.map_month() m CROSS JOIN LATERAL (SELECT max(x) AS step FROM unnest(ARRAY[70, 85, 95]) x WHERE m.calls * 100 >= m.free::bigint * x) s CROSS JOIN public.ride_reviewers r WHERE s.step IS NOT NULL AND r.is_super_admin
$$;
CREATE OR REPLACE FUNCTION public.get_geo_usage()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'limit', 2700,
    'paused', EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now()),
    'types', (SELECT jsonb_agg(to_jsonb(m)) FROM private.map_month() m),
    'resets_at', (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC',
    'months', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.month DESC, m.op), '[]'::jsonb) FROM (
      SELECT to_char(day, 'YYYY-MM') AS month, op, sum(provider_calls) AS calls
      FROM private.geo_usage WHERE day >= (date_trunc('month', now() AT TIME ZONE 'UTC') - interval '3 months')::date GROUP BY 1, 2) m),
    'days', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day DESC), '[]'::jsonb) FROM (
      SELECT day, sum(credits) AS credits, sum(provider_calls) AS provider_calls, sum(cache_hits) AS cache_hits,
        sum(limited) AS limited, sum(quota_refused) AS quota_refused, sum(errors) AS errors
      FROM private.geo_usage WHERE day > (now() AT TIME ZONE 'UTC')::date - 7 GROUP BY day) d));
END;
$$;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.schedule('ridemate-map-quota-hourly', '37 * * * *', 'select private.warn_map_quota();'); END IF;
END $$;

------------------------------------------------------------------ 5. the road the driver really takes
-- The map service can offer more than one road. The driver says which one they will take, and only a road that the server itself fetched counts.
-- Without a choice it stays the first road of the map service, as before. The upper limit of the share does not change.
CREATE FUNCTION private.chosen_route(p_saved JSONB, p_meters JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(p_meters) IS DISTINCT FROM 'number' THEN p_saved->'route'
    ELSE (SELECT x FROM jsonb_array_elements(jsonb_build_array(p_saved->'route') || coalesce(p_saved->'others', '[]'::jsonb)) WITH ORDINALITY t(x, o) WHERE x->'distanceMeters' = p_meters ORDER BY o LIMIT 1) END
$$;
DO $$
DECLARE v TEXT := pg_get_functiondef('public.configure_ride(uuid, jsonb, jsonb)'::regprocedure); v_new TEXT;
BEGIN
  v_new := replace(v, 'SELECT payload->''route'' INTO v_route', 'SELECT private.chosen_route(payload, p_options->''route_meters'') INTO v_route');
  IF v_new = v THEN RAISE EXCEPTION 'configure_ride has changed: look at it again'; END IF;
  EXECUTE v_new;
  -- A ride opened for changes keeps its road.
  v := pg_get_functiondef('public.get_ride_for_edit(uuid)'::regprocedure);
  v_new := replace(v, '''vehicle_id'', v_r.vehicle_id,', '''vehicle_id'', v_r.vehicle_id, ''route_meters'', v_r.route_distance_meters,');
  IF v_new = v THEN RAISE EXCEPTION 'get_ride_for_edit has changed: look at it again'; END IF;
  EXECUTE v_new;
END $$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['private.refuse_returned_utr()', 'private.ride_settlements(text, date, date, text)', 'private.map_month()', 'private.warn_map_quota()', 'private.chosen_route(jsonb, jsonb)'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated'; END LOOP;
  FOREACH f IN ARRAY ARRAY['return_ride_payout(uuid, text)', 'get_ride_settlements(text, date, date, text, integer)', 'export_ride_settlements(text, date, date, text)', 'get_control_numbers(date, date)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || f || ' FROM PUBLIC, anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || f || ' TO authenticated'; END LOOP;
END $$;
