-- Address search and routes through the ridemate_geo Edge Function: limits, cache, usage counts,
-- and rides that use the route the server fetched instead of one sent by the browser.

-- 1. Storage (reached only through the functions below) -------------------------------
CREATE TABLE private.geo_counters (
  bucket TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
CREATE TABLE private.geo_cache (
  key TEXT PRIMARY KEY,
  op TEXT NOT NULL,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_geo_cache_expiry ON private.geo_cache (expires_at);
CREATE TABLE private.geo_usage (
  day DATE NOT NULL,
  op TEXT NOT NULL,
  provider_calls INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  cache_hits INTEGER NOT NULL DEFAULT 0,
  limited INTEGER NOT NULL DEFAULT 0,
  quota_refused INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, op)
);
ALTER TABLE private.geo_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.geo_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.geo_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.geo_counters, private.geo_cache, private.geo_usage FROM PUBLIC, anon, authenticated;

-- 2. Helpers --------------------------------------------------------------------------
-- The search text or position is hashed, not stored, in the key.
CREATE FUNCTION private.geo_key(p_op TEXT, p_request JSONB)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT p_op || ':' || encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
$$;

-- Adds p_cost to a counter. Returns the new total, or NULL (and adds nothing) if that would pass p_max.
CREATE FUNCTION private.geo_take(p_bucket TEXT, p_window TIMESTAMPTZ, p_cost INTEGER, p_max INTEGER)
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO private.geo_counters AS c (bucket, window_start, n) SELECT p_bucket, p_window, p_cost WHERE p_cost <= p_max
  ON CONFLICT (bucket, window_start) DO UPDATE SET n = c.n + p_cost WHERE c.n + p_cost <= p_max
  RETURNING n;
$$;

CREATE FUNCTION private.geo_count(p_op TEXT, p_calls INTEGER, p_credits INTEGER, p_hits INTEGER, p_limited INTEGER, p_quota INTEGER, p_errors INTEGER)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO private.geo_usage AS u VALUES ((now() AT TIME ZONE 'UTC')::date, p_op, p_calls, p_credits, p_hits, p_limited, p_quota, p_errors)
  ON CONFLICT (day, op) DO UPDATE SET provider_calls = u.provider_calls + p_calls, credits = u.credits + p_credits, cache_hits = u.cache_hits + p_hits,
    limited = u.limited + p_limited, quota_refused = u.quota_refused + p_quota, errors = u.errors + p_errors;
$$;

-- 3. Called by the Edge Function before and after it asks Geoapify --------------------
-- Geoapify's free plan allows 3000 credits a day and 5 requests a second. We stop at 2700 a day and 240 a
-- minute. Visitors who are not signed in share at most 1500, so they can never use up everyone's search.
CREATE FUNCTION public.geo_begin(p_op TEXT, p_request JSONB, p_user_id UUID, p_visitor TEXT, p_credits INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c_day CONSTANT INTEGER := 2700;
  c_visitors_day CONSTANT INTEGER := 1500;
  c_minute CONSTANT INTEGER := 240;
  c_warn CONSTANT INTEGER := 2160;
  v_min TIMESTAMPTZ := date_trunc('minute', now());
  v_day TIMESTAMPTZ := date_trunc('day', now(), 'UTC');
  v_who TEXT := CASE WHEN p_user_id IS NULL THEN 'visitor:' || p_visitor ELSE 'user:' || p_user_id END;
  v_row private.geo_cache%ROWTYPE;
  v_found BOOLEAN;
  v_state TEXT;
  v_n INTEGER;
BEGIN
  IF p_op NOT IN ('autocomplete', 'reverse', 'route') OR p_request IS NULL OR p_visitor IS NULL OR p_credits NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001';
  END IF;
  -- Many people can share one mobile network address, so the network limit is higher than the personal one.
  IF private.geo_take(v_who || ':min', v_min, 1, CASE WHEN p_user_id IS NULL THEN 30 ELSE 40 END) IS NULL
    OR private.geo_take('net:' || p_visitor || ':min', v_min, 1, 120) IS NULL THEN
    PERFORM private.geo_count(p_op, 0, 0, 0, 1, 0, 0);
    RETURN jsonb_build_object('state', 'limited', 'retry_after', greatest(1, ceil(extract(epoch FROM v_min + interval '1 minute' - clock_timestamp())))::integer);
  END IF;

  SELECT * INTO v_row FROM private.geo_cache WHERE key = private.geo_key(p_op, p_request);
  v_found := FOUND;
  IF v_found AND v_row.expires_at > now() THEN
    PERFORM private.geo_count(p_op, 0, 0, 1, 0, 0, 0);
    RETURN jsonb_build_object('state', 'hit', 'payload', v_row.payload);
  END IF;

  IF private.geo_take(v_who || ':day', v_day, p_credits, CASE WHEN p_user_id IS NULL THEN 200 ELSE 400 END) IS NULL
    OR private.geo_take('net:' || p_visitor || ':day', v_day, p_credits, 1000) IS NULL THEN
    v_state := 'limited';
  ELSIF EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now())
    OR private.geo_take('all:min', v_min, 1, c_minute) IS NULL
    OR (p_user_id IS NULL AND private.geo_take('visitors:day', v_day, p_credits, c_visitors_day) IS NULL) THEN
    v_state := 'quota';
  ELSE
    v_n := private.geo_take('all:day', v_day, p_credits, c_day);
    IF v_n IS NULL THEN v_state := 'quota';
    ELSIF v_n >= c_warn AND v_n - p_credits < c_warn THEN
      PERFORM private.ride_notify(r.user_id, 'GEO_USAGE_HIGH', 'Address search is close to today''s limit',
        v_n || ' of ' || c_day || ' Geoapify credits are used. Check RideMate Admin > Settings.') FROM public.ride_reviewers r;
    END IF;
  END IF;

  IF v_state IS NULL THEN
    PERFORM private.geo_count(p_op, 1, p_credits, 0, 0, 0, 0);
    RETURN jsonb_build_object('state', 'fetch');
  END IF;
  PERFORM private.geo_count(p_op, 0, 0, 0, (v_state = 'limited')::integer, (v_state = 'quota')::integer, 0);
  -- An older answer is better than none.
  IF v_found THEN RETURN jsonb_build_object('state', 'stale', 'payload', v_row.payload); END IF;
  RETURN jsonb_build_object('state', v_state, 'retry_after', 3600);
END;
$$;

CREATE FUNCTION public.geo_finish(p_op TEXT, p_request JSONB, p_payload JSONB, p_status INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_key TEXT := private.geo_key(p_op, p_request); v_old JSONB;
BEGIN
  IF p_payload IS NOT NULL THEN
    -- Geoapify allows storing results when it is credited. Positions are kept for the shortest time.
    INSERT INTO private.geo_cache (key, op, payload, expires_at)
    VALUES (v_key, p_op, p_payload, now() + CASE p_op WHEN 'autocomplete' THEN interval '30 days' WHEN 'route' THEN interval '3 days' ELSE interval '1 day' END)
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at, created_at = now();
    RETURN '{}'::jsonb;
  END IF;
  PERFORM private.geo_count(p_op, 0, 0, 0, 0, 0, 1);
  -- 429: Geoapify says slow down. Stop asking for 30 seconds.
  IF p_status = 429 THEN
    INSERT INTO private.geo_counters VALUES ('pause', now() + interval '30 seconds', 1) ON CONFLICT DO NOTHING;
  END IF;
  SELECT payload INTO v_old FROM private.geo_cache WHERE key = v_key;
  RETURN jsonb_build_object('payload', v_old);
END;
$$;

CREATE FUNCTION private.clean_geo()
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM private.geo_counters WHERE window_start < now() - interval '2 days';
  DELETE FROM private.geo_cache WHERE expires_at < now() - CASE op WHEN 'reverse' THEN interval '0' ELSE interval '7 days' END;
  DELETE FROM private.geo_cache WHERE key IN (SELECT key FROM private.geo_cache WHERE op = 'route' ORDER BY created_at DESC OFFSET 3000);
  DELETE FROM private.geo_cache WHERE key IN (SELECT key FROM private.geo_cache WHERE op <> 'route' ORDER BY created_at DESC OFFSET 20000);
  DELETE FROM private.geo_usage WHERE day < current_date - 180;
$$;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('ridemate-clean-geo-hourly', '23 * * * *', 'select private.clean_geo();');
  END IF;
END;
$$;

CREATE FUNCTION public.get_geo_usage()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'limit', 2700,
    'paused', EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now()),
    'days', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day DESC), '[]'::jsonb) FROM (
      SELECT day, sum(credits) AS credits, sum(provider_calls) AS provider_calls, sum(cache_hits) AS cache_hits,
        sum(limited) AS limited, sum(quota_refused) AS quota_refused, sum(errors) AS errors
      FROM private.geo_usage WHERE day > (now() AT TIME ZONE 'UTC')::date - 7 GROUP BY day) d));
END;
$$;

-- 4. Rides use the route the server fetched -------------------------------------------
-- p_route is no longer read. It stays so that the signature does not change.
CREATE OR REPLACE FUNCTION public.configure_ride(p_ride_id UUID, p_route JSONB, p_options JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_r public.rides%ROWTYPE;
  v_stops JSONB := coalesce(p_options->'stops', '[]'::jsonb);
  v_points JSONB;
  v_route JSONB;
  v_line extensions.geometry;
  v_secs INTEGER;
  v_len INTEGER;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS: Only a draft can be changed here' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(v_stops) <> 'array' OR jsonb_array_length(v_stops) > 3 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Add up to 3 stops' USING ERRCODE = 'P0001';
  END IF;

  SELECT jsonb_agg(jsonb_build_array(trim_scale(round(x.lat, 5)), trim_scale(round(x.lon, 5))) ORDER BY x.o) INTO v_points FROM (
    SELECT 0 AS o, v_r.pickup_lat::numeric AS lat, v_r.pickup_lon::numeric AS lon
    UNION ALL SELECT o, (s->>'lat')::numeric, (s->>'lon')::numeric FROM jsonb_array_elements(v_stops) WITH ORDINALITY AS t(s, o)
    UNION ALL SELECT 99, v_r.destination_lat::numeric, v_r.destination_lon::numeric
  ) x;
  SELECT payload->'route' INTO v_route FROM private.geo_cache WHERE key = private.geo_key('route', jsonb_build_object('w', v_points));
  IF v_route IS NULL THEN
    RAISE EXCEPTION 'ROUTE_REQUIRED: Recalculate the route on the map, then try again' USING ERRCODE = 'P0001';
  END IF;
  v_secs := (v_route->>'durationSeconds')::integer;
  v_len := (v_route->>'distanceMeters')::integer;
  SELECT extensions.ST_SetSRID(extensions.ST_MakeLine(extensions.ST_MakePoint((c->>1)::float8, (c->>0)::float8) ORDER BY o), 4326)
    INTO v_line FROM jsonb_array_elements(v_route->'coordinates') WITH ORDINALITY AS x(c, o);
  IF NOT extensions.ST_DWithin(extensions.ST_StartPoint(v_line)::extensions.geography, v_r.pickup_point, 2000)
    OR NOT extensions.ST_DWithin(extensions.ST_EndPoint(v_line)::extensions.geography, v_r.destination_point, 2000) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: These places are too far from a road. Choose nearby places.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
  VALUES (p_ride_id, extensions.ST_SimplifyPreserveTopology(v_line, 0.0001)::extensions.geography, false)
  ON CONFLICT (ride_id) DO UPDATE SET route_line = EXCLUDED.route_line, is_provisional = false;
  DELETE FROM public.ride_stops WHERE ride_id = p_ride_id;
  INSERT INTO public.ride_stops (ride_id, stop_order, stop_name, stop_address, stop_lat, stop_lon)
  SELECT p_ride_id, o, left(trim(s->>'name'), 200), left(coalesce(s->>'address', s->>'name'), 500), (s->>'lat')::float8, (s->>'lon')::float8
  FROM jsonb_array_elements(v_stops) WITH ORDINALITY AS t(s, o);

  UPDATE public.rides SET
    route_distance_meters = v_len,
    route_duration_seconds = v_secs,
    estimated_arrival_at = departure_at + make_interval(secs => v_secs),
    pickup_state = lower(trim(p_options->>'pickup_state')),
    destination_state = lower(trim(p_options->>'destination_state')),
    luggage_allowance = coalesce(p_options->>'luggage_allowance', luggage_allowance),
    waiting_time_minutes = coalesce((p_options->>'waiting_time_minutes')::integer, waiting_time_minutes),
    notes = left(p_options->>'notes', 500),
    instant_booking = coalesce((p_options->>'instant_booking')::boolean, false),
    ac_available = coalesce((p_options->>'ac_available')::boolean, false),
    smoking_allowed = coalesce((p_options->>'smoking_allowed')::boolean, false),
    pets_allowed = coalesce((p_options->>'pets_allowed')::boolean, false),
    updated_at = now()
  WHERE id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'route_distance_meters', v_len);
END;
$$;

-- 5. Grants ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.geo_key(TEXT, JSONB), private.geo_take(TEXT, TIMESTAMPTZ, INTEGER, INTEGER),
  private.geo_count(TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER), private.clean_geo()
FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.geo_begin(TEXT, JSONB, UUID, TEXT, INTEGER), public.geo_finish(TEXT, JSONB, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.geo_begin(TEXT, JSONB, UUID, TEXT, INTEGER), public.geo_finish(TEXT, JSONB, JSONB, INTEGER) TO service_role;
REVOKE ALL ON FUNCTION public.get_geo_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_geo_usage() TO authenticated;
