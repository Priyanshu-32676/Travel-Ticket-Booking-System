-- Live tracking that follows the road the driver really takes.
-- A position now comes with its speed, direction, time and number, so that an old one never replaces a newer one.
-- The route of a ride under way is kept apart from the planned route. It is calculated again when the driver leaves it.
-- Everything here belongs to one ride, is seen only by its driver and its confirmed passengers, and is deleted when sharing stops or the ride ends.

ALTER TABLE public.ride_live_locations
  ADD COLUMN speed_mps REAL CHECK (speed_mps BETWEEN 0 AND 90),
  ADD COLUMN heading REAL CHECK (heading >= 0 AND heading < 360),
  ADD COLUMN still BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(), -- when the phone measured it, by our clock
  ADD COLUMN seq BIGINT NOT NULL DEFAULT 0;

-- The road driven so far, for the line on the map.
CREATE TABLE public.ride_live_points (
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  recorded_at TIMESTAMPTZ NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  PRIMARY KEY (ride_id, recorded_at)
);
CREATE TABLE public.ride_live_routes (
  ride_id UUID PRIMARY KEY REFERENCES public.rides(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 0,
  line JSONB, -- [[lat, lon], …] from the place of the calculation to the destination
  steps JSONB,
  distance_meters INTEGER CHECK (distance_meters >= 0),
  duration_seconds INTEGER CHECK (duration_seconds >= 0),
  reason TEXT CHECK (reason IN ('start', 'deviation', 'stops')),
  calculated_at TIMESTAMPTZ,
  tries INTEGER NOT NULL DEFAULT 0,
  tried_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.ride_live_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_live_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_live_points, public.ride_live_routes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ride_live_routes TO authenticated;
CREATE POLICY ride_live_routes_party ON public.ride_live_routes FOR SELECT TO authenticated USING (private.can_view_ride_location(ride_id));
CREATE POLICY ride_live_points_closed ON public.ride_live_points FOR SELECT TO authenticated USING (false); -- read through get_ride_track only
GRANT ALL ON public.ride_live_points, public.ride_live_routes TO service_role;
ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_live_routes;

-- Wherever the position is deleted, the driven road and the live route go with it.
CREATE FUNCTION private.forget_ride_track() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.ride_live_points WHERE ride_id = OLD.ride_id;
  DELETE FROM public.ride_live_routes WHERE ride_id = OLD.ride_id;
  RETURN NULL;
END $$;
CREATE TRIGGER forget_ride_track AFTER DELETE ON public.ride_live_locations FOR EACH ROW EXECUTE FUNCTION private.forget_ride_track();

-- The ride, if this driver may share a position now.
CREATE FUNCTION private.ride_to_share(p_ride_id UUID, p_driver UUID) RETURNS public.rides LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = p_driver;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('PUBLISHED', 'IN_PROGRESS')
    OR now() NOT BETWEEN v_r.departure_at - interval '1 hour' AND coalesce(v_r.estimated_arrival_at, v_r.departure_at) + interval '6 hours'
    OR NOT EXISTS (SELECT 1 FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
    RAISE EXCEPTION 'INVALID_STATUS: Location sharing is only available around an active ride' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_r;
END $$;

-- p_fix: lat, lon, accuracy, speed, heading, still, seq, age_ms. The phone sends the age, not a time, because its clock may be wrong.
-- p_trail: [[lat, lon, age in ms], …], places passed since the last answer, also those of a time without a connection.
CREATE FUNCTION public.share_ride_position(p_ride_id UUID, p_fix JSONB, p_trail JSONB DEFAULT '[]') RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_old public.ride_live_locations%ROWTYPE; v_now TIMESTAMPTZ := clock_timestamp(); v_at TIMESTAMPTZ;
  v_lat DOUBLE PRECISION := (p_fix->>'lat')::double precision; v_lon DOUBLE PRECISION := (p_fix->>'lon')::double precision;
  v_age DOUBLE PRECISION := greatest(0, coalesce((p_fix->>'age_ms')::double precision, 0)); v_seq BIGINT := (p_fix->>'seq')::bigint;
  v_speed DOUBLE PRECISION := (p_fix->>'speed')::double precision; v_heading DOUBLE PRECISION := (p_fix->>'heading')::double precision; v_far DOUBLE PRECISION;
BEGIN
  PERFORM private.require_ride_flag('live_location_enabled');
  PERFORM private.ride_to_share(p_ride_id, auth.uid());
  IF v_lat IS NULL OR v_lon IS NULL OR v_seq IS NULL OR NOT (v_lat BETWEEN -90 AND 90) OR NOT (v_lon BETWEEN -180 AND 180) OR (v_lat = 0 AND v_lon = 0)
    OR jsonb_typeof(p_trail) IS DISTINCT FROM 'array' OR jsonb_array_length(p_trail) > 300 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This position cannot be used' USING ERRCODE = 'P0001';
  END IF;
  -- Two readings of one ride wait for each other, so that the newer one wins.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_position:' || p_ride_id::text, 0));
  SELECT * INTO v_old FROM public.ride_live_locations WHERE ride_id = p_ride_id;
  v_at := v_now - make_interval(secs => v_age / 1000);

  -- Places passed without a connection still belong to the driven road.
  INSERT INTO public.ride_live_points (ride_id, recorded_at, lat, lon)
  SELECT p_ride_id, date_trunc('second', v_now - make_interval(secs => greatest(0, (t->>2)::double precision) / 1000)), (t->>0)::double precision, (t->>1)::double precision
  FROM jsonb_array_elements(p_trail) t WHERE jsonb_typeof(t) = 'array' AND (t->>2)::double precision < 7200000 AND (SELECT count(*) FROM public.ride_live_points WHERE ride_id = p_ride_id) < 5000
  ON CONFLICT DO NOTHING;

  IF v_old.ride_id IS NOT NULL AND v_seq <= v_old.seq THEN RETURN jsonb_build_object('accepted', false, 'why', 'old', 'seq', v_old.seq); END IF;
  IF v_age > 30000 THEN RETURN jsonb_build_object('accepted', false, 'why', 'late', 'seq', coalesce(v_old.seq, 0)); END IF;
  IF v_old.updated_at > v_now - interval '900 milliseconds' THEN RETURN jsonb_build_object('accepted', false, 'why', 'soon', 'seq', v_old.seq); END IF;
  IF v_old.ride_id IS NOT NULL THEN
    v_far := extensions.ST_Distance(extensions.ST_SetSRID(extensions.ST_MakePoint(v_old.lon, v_old.lat), 4326)::extensions.geography, extensions.ST_SetSRID(extensions.ST_MakePoint(v_lon, v_lat), 4326)::extensions.geography);
    -- Nobody drives a kilometre and then 360 km/h. The next readings are measured again, and the time that passes makes room for them.
    IF v_far > 1000 + 100 * extract(epoch FROM v_now - v_old.updated_at) THEN RETURN jsonb_build_object('accepted', false, 'why', 'jump', 'seq', v_old.seq); END IF;
  END IF;
  INSERT INTO public.ride_live_locations (ride_id, lat, lon, accuracy_meters, speed_mps, heading, still, recorded_at, seq, updated_at)
  VALUES (p_ride_id, v_lat, v_lon, least(5000, greatest(0, round((p_fix->>'accuracy')::numeric)))::integer, CASE WHEN v_speed BETWEEN 0 AND 90 THEN v_speed END,
    CASE WHEN v_heading BETWEEN 0 AND 360 THEN CASE WHEN v_heading::real >= 360 THEN 0 ELSE v_heading END END, coalesce((p_fix->>'still')::boolean, false), v_at, v_seq, v_now)
  ON CONFLICT (ride_id) DO UPDATE SET lat = EXCLUDED.lat, lon = EXCLUDED.lon, accuracy_meters = EXCLUDED.accuracy_meters, speed_mps = EXCLUDED.speed_mps, heading = EXCLUDED.heading,
    still = EXCLUDED.still, recorded_at = EXCLUDED.recorded_at, seq = EXCLUDED.seq, updated_at = EXCLUDED.updated_at;
  RETURN jsonb_build_object('accepted', true, 'seq', v_seq, 'route_version', (SELECT version FROM public.ride_live_routes WHERE ride_id = p_ride_id));
END $$;

-- The call of pages that were opened before this change.
CREATE OR REPLACE FUNCTION public.update_ride_location(p_ride_id UUID, p_lat DOUBLE PRECISION, p_lon DOUBLE PRECISION, p_accuracy_meters INTEGER) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_flag('live_location_enabled');
  PERFORM private.ride_to_share(p_ride_id, auth.uid());
  INSERT INTO public.ride_live_locations (ride_id, lat, lon, accuracy_meters, recorded_at, seq, updated_at) VALUES (p_ride_id, p_lat, p_lon, p_accuracy_meters, clock_timestamp(), 1, clock_timestamp())
  ON CONFLICT (ride_id) DO UPDATE SET lat = EXCLUDED.lat, lon = EXCLUDED.lon, accuracy_meters = EXCLUDED.accuracy_meters, speed_mps = NULL, heading = NULL, still = false,
    recorded_at = EXCLUDED.recorded_at, seq = public.ride_live_locations.seq + 1, updated_at = EXCLUDED.updated_at
  WHERE public.ride_live_locations.updated_at < clock_timestamp() - interval '5 seconds';
  RETURN jsonb_build_object('sharing', true);
END $$;

-- All that a map needs when it opens, or after a lost connection. NULL for everybody who is not part of the ride.
-- now: our clock, so that the age of a position is right on a phone with a wrong one.
CREATE FUNCTION public.get_ride_track(p_ride_id UUID) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('now', clock_timestamp(),
    'position', (SELECT to_jsonb(l) FROM public.ride_live_locations l WHERE l.ride_id = p_ride_id),
    'route', (SELECT to_jsonb(t) - 'tries' - 'tried_at' FROM public.ride_live_routes t WHERE t.ride_id = p_ride_id AND t.line IS NOT NULL),
    'trail', coalesce((SELECT jsonb_agg(jsonb_build_array(round(x.lat::numeric, 5), round(x.lon::numeric, 5)) ORDER BY x.recorded_at) FROM public.ride_live_points x WHERE x.ride_id = p_ride_id), '[]'::jsonb))
  WHERE private.can_view_ride_location(p_ride_id) AND EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.live_location_enabled AND NOT f.maintenance_mode)
$$;

------------------------------------------------------------------ the route from where the driver is now
-- Only the Edge Function calls these two. It knows who asks, and the map service is asked from the place the driver has shared, never from one in the request.
CREATE FUNCTION public.begin_live_route(p_ride_id UUID, p_driver UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE; v_l public.ride_live_locations%ROWTYPE; v_t public.ride_live_routes%ROWTYPE; v_stops JSONB; v_wait INTEGER;
BEGIN
  PERFORM private.require_ride_flag('live_location_enabled');
  v_r := private.ride_to_share(p_ride_id, p_driver);
  IF p_reason IS NULL OR p_reason NOT IN ('start', 'deviation', 'stops') THEN RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_l FROM public.ride_live_locations WHERE ride_id = p_ride_id;
  IF v_l.ride_id IS NULL OR v_l.updated_at < clock_timestamp() - interval '45 seconds' THEN RETURN jsonb_build_object('state', 'no_position'); END IF;
  SELECT * INTO v_t FROM public.ride_live_routes WHERE ride_id = p_ride_id FOR UPDATE;
  v_wait := CASE WHEN v_t.ride_id IS NULL THEN 0 WHEN v_t.tries >= 150 THEN 3600 ELSE ceil(extract(epoch FROM v_t.tried_at + interval '12 seconds' - clock_timestamp()))::integer END;
  IF v_wait > 0 THEN RETURN jsonb_build_object('state', 'wait', 'retry_after', v_wait); END IF;
  INSERT INTO public.ride_live_routes (ride_id, tries, tried_at) VALUES (p_ride_id, 1, clock_timestamp())
  ON CONFLICT (ride_id) DO UPDATE SET tries = public.ride_live_routes.tries + 1, tried_at = EXCLUDED.tried_at;
  -- Everybody who still waits or still has to get off, and the stops between, in the order of the planned road.
  SELECT jsonb_agg(jsonb_build_array(s.lat, s.lon) ORDER BY s.f) INTO v_stops FROM (
    SELECT b.from_fraction AS f, b.pickup_lat AS lat, b.pickup_lon AS lon FROM public.ride_bookings b WHERE b.ride_id = p_ride_id AND b.status IN ('CONFIRMED', 'DRIVER_ARRIVED')
    UNION ALL SELECT b.to_fraction, b.drop_lat, b.drop_lon FROM public.ride_bookings b WHERE b.ride_id = p_ride_id AND b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')
    UNION ALL SELECT 2, v_r.destination_lat, v_r.destination_lon) s;
  RETURN jsonb_build_object('state', 'go', 'from', jsonb_build_array(v_l.lat, v_l.lon), 'heading', CASE WHEN v_l.speed_mps > 2.5 THEN v_l.heading END, 'stops', v_stops,
    'trace', (SELECT jsonb_agg(jsonb_build_array(x.lat, x.lon) ORDER BY x.recorded_at) FROM (SELECT * FROM public.ride_live_points WHERE ride_id = p_ride_id AND recorded_at > now() - interval '2 minutes' ORDER BY recorded_at DESC LIMIT 12) x),
    'planned', CASE WHEN v_t.line IS NULL THEN (SELECT extensions.ST_AsGeoJSON(extensions.ST_Simplify(g.route_line::extensions.geometry, 0.0005), 5)::jsonb->'coordinates' FROM public.ride_route_geometry g WHERE g.ride_id = p_ride_id AND NOT g.is_provisional) END);
END $$;
CREATE FUNCTION public.finish_live_route(p_ride_id UUID, p_reason TEXT, p_route JSONB) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v public.ride_live_routes%ROWTYPE;
BEGIN
  -- The ride may have ended meanwhile: then nothing is written.
  UPDATE public.ride_live_routes SET version = version + 1, line = p_route->'line', steps = p_route->'steps', distance_meters = (p_route->>'distance_meters')::integer, duration_seconds = (p_route->>'duration_seconds')::integer,
    reason = p_reason, calculated_at = clock_timestamp()
  WHERE ride_id = p_ride_id AND jsonb_typeof(p_route->'line') = 'array' AND jsonb_array_length(p_route->'line') BETWEEN 2 AND 5000 RETURNING * INTO v;
  RETURN CASE WHEN v.ride_id IS NOT NULL THEN to_jsonb(v) - 'tries' - 'tried_at' END;
END $$;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['private.forget_ride_track()', 'private.ride_to_share(uuid, uuid)', 'public.begin_live_route(uuid, uuid, text)', 'public.finish_live_route(uuid, text, jsonb)', 'public.share_ride_position(uuid, jsonb, jsonb)', 'public.get_ride_track(uuid)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated'; END LOOP;
  GRANT EXECUTE ON FUNCTION public.begin_live_route(uuid, uuid, text), public.finish_live_route(uuid, text, jsonb) TO service_role;
  GRANT EXECUTE ON FUNCTION public.share_ride_position(uuid, jsonb, jsonb), public.get_ride_track(uuid) TO authenticated;
END $$;
