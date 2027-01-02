-- RideMate: drivers see matching requests, series, changed times, stops, saved places, review moderation,
-- and members are approved only after their identity document.

-- 1. Members ----------------------------------------------------------------------------
-- Same as before, plus the identity check.
CREATE OR REPLACE FUNCTION public.review_ride_membership(p_user_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001'; END IF;
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF p_decision NOT IN ('active', 'rejected') THEN RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001'; END IF;
  IF p_decision = 'active' AND NOT EXISTS (
    SELECT 1 FROM public.ride_documents d WHERE d.owner_id = p_user_id AND d.doc_category = 'identity_age' AND d.status = 'approved'
      AND (d.expires_at IS NULL OR d.expires_at >= current_date)) THEN
    RAISE EXCEPTION 'IDENTITY_REQUIRED: Approve this member''s identity and age proof first' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_members SET membership_status = p_decision, identity_verification_status = CASE WHEN p_decision = 'active' THEN 'approved' ELSE 'rejected' END, adult_verified_at = CASE WHEN p_decision = 'active' THEN COALESCE(adult_verified_at, now()) ELSE adult_verified_at END, updated_at = now() WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, p_user_id, 'REVIEW_MEMBERSHIP_' || upper(p_decision), 'ride_members', p_user_id, p_reason);
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', p_decision);
END;
$$;

-- 2. Rides: change the time, repeat as a series, show stops ----------------------------
ALTER TABLE public.rides ADD COLUMN series_id UUID;
CREATE INDEX idx_rides_series ON public.rides (series_id) WHERE series_id IS NOT NULL;

-- Same as before, but a published ride may move to another time while nobody has asked for a seat.
CREATE OR REPLACE FUNCTION public.update_ride(
  p_ride_id UUID, p_departure_at TIMESTAMPTZ DEFAULT NULL, p_seats_offered INTEGER DEFAULT NULL,
  p_waiting_time_minutes INTEGER DEFAULT NULL, p_notes TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_capacity INTEGER; v_moved BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_uid::text, 0));
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('DRAFT', 'PUBLISHED') THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  IF p_departure_at IS DISTINCT FROM v_r.departure_at AND p_departure_at IS NOT NULL THEN
    IF p_departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;
    -- A published time is what passengers agreed to, so it can move only while nobody has asked for a seat.
    IF v_r.status = 'PUBLISHED' THEN
      IF EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = p_ride_id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
        RAISE EXCEPTION 'INVALID_STATUS: Someone has asked for a seat. Cancel this ride to change the time.' USING ERRCODE = 'P0001';
      END IF;
      IF p_departure_at > now() + interval '60 days' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose a date within 60 days' USING ERRCODE = 'P0001'; END IF;
      IF NOT private.ride_driver_ready(v_uid, v_r.vehicle_id, (p_departure_at AT TIME ZONE 'Asia/Kolkata')::date) THEN
        RAISE EXCEPTION 'DRIVER_NOT_READY: Your documents must be valid on the new date' USING ERRCODE = 'P0001';
      END IF;
      v_moved := true;
    END IF;
  END IF;
  IF p_seats_offered IS NOT NULL THEN
    SELECT registered_seating_capacity INTO v_capacity FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
    IF p_seats_offered < greatest(1, v_r.reserved_seats) OR p_seats_offered > v_capacity - v_r.existing_occupants THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid offered seats' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.rides SET
    departure_at = coalesce(p_departure_at, departure_at),
    estimated_arrival_at = coalesce(p_departure_at, departure_at) + make_interval(secs => route_duration_seconds),
    seats_offered = coalesce(p_seats_offered, seats_offered),
    waiting_time_minutes = coalesce(p_waiting_time_minutes, waiting_time_minutes),
    notes = coalesce(left(p_notes, 500), notes), updated_at = now()
  WHERE id = p_ride_id;
  -- Checked after the change. An error here undoes it.
  IF v_moved AND private.passenger_has_overlap(v_uid, p_ride_id) THEN
    RAISE EXCEPTION 'TIME_CONFLICT: You already have a ride at this time' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'updated', true);
END;
$$;

-- Same as before, plus the series and the stops.
CREATE OR REPLACE FUNCTION public.repeat_ride(p_ride_id UUID, p_departures TIMESTAMPTZ[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_at TIMESTAMPTZ; v_id UUID; v_count INTEGER := 0;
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
      waiting_time_minutes, max_detour_meters, luggage_allowance, helmet_available, notes, visibility,
      instant_booking, ac_available, smoking_allowed, pets_allowed, contribution_paise, series_id)
    VALUES (v_uid, v_r.vehicle_id, v_r.pickup_name, v_r.pickup_address, v_r.pickup_lat, v_r.pickup_lon, v_r.pickup_city, v_r.pickup_state,
      v_r.destination_name, v_r.destination_address, v_r.destination_lat, v_r.destination_lon, v_r.destination_city, v_r.destination_state,
      v_at, v_at + make_interval(secs => v_r.route_duration_seconds), v_r.route_distance_meters, v_r.route_duration_seconds, v_r.existing_occupants, v_r.seats_offered,
      v_r.waiting_time_minutes, v_r.max_detour_meters, v_r.luggage_allowance, v_r.helmet_available, v_r.notes, v_r.visibility,
      v_r.instant_booking, v_r.ac_available, v_r.smoking_allowed, v_r.pets_allowed, v_r.contribution_paise, v_r.series_id)
    RETURNING id INTO v_id;
    INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
    SELECT v_id, route_line, is_provisional FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
    INSERT INTO public.ride_stops (ride_id, stop_order, stop_name, stop_address, stop_lat, stop_lon)
    SELECT v_id, stop_order, stop_name, stop_address, stop_lat, stop_lon FROM public.ride_stops WHERE ride_id = p_ride_id;
    PERFORM public.publish_ride(v_id);
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('created', v_count);
END;
$$;

CREATE FUNCTION public.cancel_ride_series(p_ride_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_series UUID; v_x RECORD; v_count INTEGER := 0;
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  SELECT series_id INTO v_series FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid();
  IF v_series IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: This ride is not part of a series' USING ERRCODE = 'P0001'; END IF;
  FOR v_x IN SELECT id FROM public.rides WHERE series_id = v_series AND rider_id = auth.uid()
    AND status IN ('PUBLISHED', 'FULL') AND departure_at > now() ORDER BY id LOOP
    PERFORM private.cancel_ride_and_bookings(v_x.id, p_reason);
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('cancelled', v_count);
END;
$$;

-- Same as before, plus the names of the stops.
CREATE OR REPLACE FUNCTION public.get_ride_details(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_v public.ride_vehicles%ROWTYPE; v_exact BOOLEAN; v_booking UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  v_exact := private.can_view_ride_location(p_ride_id);
  IF NOT v_exact AND NOT coalesce(private.is_ride_reviewer(), false) AND (
    v_r.status <> 'PUBLISHED' OR v_r.visibility <> 'PUBLIC' OR NOT private.ride_access_allowed()
    OR private.ride_blocked(v_uid, v_r.rider_id)
  ) THEN
    RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
  SELECT id INTO v_booking FROM public.ride_bookings
  WHERE ride_id = p_ride_id AND passenger_id = v_uid AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS');
  RETURN jsonb_build_object(
    'id', v_r.id, 'ride_reference', v_r.ride_reference, 'status', v_r.status, 'visibility', v_r.visibility,
    'is_owner', v_r.rider_id = v_uid, 'my_booking_id', v_booking,
    'pickup_name', v_r.pickup_name, 'destination_name', v_r.destination_name,
    'pickup_lat', CASE WHEN v_exact THEN v_r.pickup_lat ELSE round(v_r.pickup_lat::numeric, 2) END,
    'pickup_lon', CASE WHEN v_exact THEN v_r.pickup_lon ELSE round(v_r.pickup_lon::numeric, 2) END,
    'dest_lat', CASE WHEN v_exact THEN v_r.destination_lat ELSE round(v_r.destination_lat::numeric, 2) END,
    'dest_lon', CASE WHEN v_exact THEN v_r.destination_lon ELSE round(v_r.destination_lon::numeric, 2) END,
    'stops', (SELECT coalesce(jsonb_agg(s.stop_name ORDER BY s.stop_order), '[]'::jsonb) FROM public.ride_stops s WHERE s.ride_id = p_ride_id),
    'departure_at', v_r.departure_at, 'estimated_arrival_at', v_r.estimated_arrival_at,
    'distance_km', round(v_r.route_distance_meters::numeric / 1000, 1), 'duration_minutes', round(v_r.route_duration_seconds::numeric / 60),
    'remaining_seats', private.ride_free_seats(p_ride_id, 0, 1), 'seats_offered', v_r.seats_offered,
    'waiting_time_minutes', v_r.waiting_time_minutes, 'luggage_allowance', v_r.luggage_allowance, 'notes', v_r.notes,
    'helmet_available', v_r.helmet_available, 'instant_booking', v_r.instant_booking, 'ac_available', v_r.ac_available,
    'smoking_allowed', v_r.smoking_allowed, 'pets_allowed', v_r.pets_allowed,
    'vehicle_type', v_v.vehicle_type, 'manufacturer', v_v.manufacturer, 'model', v_v.model, 'vehicle_colour', v_v.vehicle_colour,
    'masked_registration', private.mask_registration(v_v.registration_number),
    'driver', private.ride_public_person(v_r.rider_id)
  );
END;
$$;

-- 3. Requests that match a driver's ride -------------------------------------------------
CREATE TABLE public.ride_request_invites (
  request_id UUID NOT NULL REFERENCES public.ride_passenger_requests(id) ON DELETE CASCADE,
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, ride_id)
);
CREATE INDEX idx_ride_request_invites_ride ON public.ride_request_invites (ride_id);
ALTER TABLE public.ride_request_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_request_invites FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.requests_for_ride(p_ride_id UUID)
RETURNS TABLE (request_id UUID, passenger_id UUID, seats INTEGER, wanted_at TIMESTAMPTZ, pickup_m DOUBLE PRECISION, drop_m DOUBLE PRECISION, trip_km NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT q.id, q.passenger_id, q.required_seats, q.desired_departure_at, x.pickup_m, x.drop_m, round((r.route_distance_meters * (x.t - x.f))::numeric / 1000)
  FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id
  JOIN public.ride_passenger_requests q ON q.status = 'OPEN' AND q.visibility = 'PUBLIC' AND q.expires_at > now() AND q.passenger_id <> r.rider_id
  CROSS JOIN LATERAL (SELECT
    extensions.ST_Distance(g.route_line, q.pickup_point) AS pickup_m, extensions.ST_Distance(g.route_line, q.destination_point) AS drop_m,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.pickup_point::extensions.geometry) AS f,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.destination_point::extensions.geometry) AS t) x
  WHERE r.id = p_ride_id AND r.rider_id = auth.uid() AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND extensions.ST_DWithin(g.route_line, q.pickup_point, 5000) AND extensions.ST_DWithin(g.route_line, q.destination_point, 5000)
    AND x.f < x.t AND q.required_seats <= private.ride_free_seats(r.id, x.f, x.t)
    AND r.departure_at BETWEEN q.desired_departure_at - make_interval(mins => greatest(60, q.flex_minutes))
      AND q.desired_departure_at + make_interval(mins => greatest(60, q.flex_minutes))
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
    AND EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = q.passenger_id AND m.membership_status = 'active');
$$;

-- Shows how far the places are from the route, never the places themselves.
CREATE FUNCTION public.get_requests_for_ride(p_ride_id UUID)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  RETURN QUERY SELECT jsonb_build_object('request_id', q.request_id, 'seats', q.seats, 'wanted_at', q.wanted_at, 'trip_km', q.trip_km,
      'pickup_walk_meters', round(q.pickup_m / 500) * 500, 'drop_walk_meters', round(q.drop_m / 500) * 500,
      'passenger', private.ride_public_person(q.passenger_id),
      'invited', EXISTS (SELECT 1 FROM public.ride_request_invites i WHERE i.request_id = q.request_id AND i.ride_id = p_ride_id))
    FROM private.requests_for_ride(p_ride_id) q ORDER BY q.wanted_at, q.request_id LIMIT 25;
END;
$$;

CREATE FUNCTION public.invite_ride_request(p_ride_id UUID, p_request_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_passenger UUID; v_r RECORD;
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.require_ridemate_enabled('public');
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || auth.uid()::text, 0));
  SELECT passenger_id INTO v_passenger FROM private.requests_for_ride(p_ride_id) q WHERE q.request_id = p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This request no longer matches your ride' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ride_request_invites i JOIN public.rides r ON r.id = i.ride_id WHERE r.rider_id = auth.uid() AND i.created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can invite 20 people a day' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_request_invites (request_id, ride_id) VALUES (p_request_id, p_ride_id) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    SELECT ride_reference, departure_at INTO v_r FROM public.rides WHERE id = p_ride_id;
    PERFORM private.ride_notify(v_passenger, 'REQUEST_INVITE', 'A driver is going your way',
      'Ride ' || v_r.ride_reference || ' leaves ' || to_char(v_r.departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon, HH12:MI am') || ' IST. Open Request a Ride to see it.');
  END IF;
  RETURN jsonb_build_object('invited', true);
END;
$$;

CREATE FUNCTION public.get_my_ride_invites()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('request_id', i.request_id, 'ride_id', r.id, 'ride_reference', r.ride_reference, 'departure_at', r.departure_at,
    'driver', private.ride_public_person(r.rider_id))
  FROM public.ride_request_invites i JOIN public.ride_passenger_requests q ON q.id = i.request_id JOIN public.rides r ON r.id = i.ride_id
  WHERE q.passenger_id = auth.uid() AND q.status = 'OPEN' AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
  ORDER BY r.departure_at LIMIT 20;
$$;

-- 4. Saved places (private to each member) -----------------------------------------------
CREATE TABLE public.ride_saved_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 30),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  address TEXT NOT NULL CHECK (length(address) <= 500),
  state TEXT CHECK (length(state) <= 60),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN 6 AND 37.6),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN 68 AND 97.6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_saved_places_user ON public.ride_saved_places (user_id);
ALTER TABLE public.ride_saved_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_saved_places FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.ride_saved_places TO authenticated;
GRANT INSERT (user_id, label, name, address, state, lat, lon) ON public.ride_saved_places TO authenticated;
CREATE POLICY ride_saved_places_own ON public.ride_saved_places FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE FUNCTION private.limit_ride_places()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM auth.uid() THEN RETURN NEW; END IF; -- the policy refuses it
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_places:' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM public.ride_saved_places WHERE user_id = NEW.user_id) >= 5 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can save up to 5 places' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_places_limit BEFORE INSERT ON public.ride_saved_places FOR EACH ROW EXECUTE FUNCTION private.limit_ride_places();

-- 5. Reviewers ---------------------------------------------------------------------------
-- Same as before, plus three counts.
CREATE OR REPLACE FUNCTION public.get_ride_admin_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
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
$$;

CREATE FUNCTION public.get_ride_admin_reviews(p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', v.id, 'rating', v.rating, 'comment', v.comment, 'is_hidden', v.is_hidden, 'created_at', v.created_at,
      'reviewer', a.display_name, 'reviewee', z.display_name, 'booking_reference', b.booking_reference)
    FROM public.ride_reviews v JOIN public.ride_bookings b ON b.id = v.booking_id
    LEFT JOIN public.ride_members a ON a.user_id = v.reviewer_id LEFT JOIN public.ride_members z ON z.user_id = v.reviewee_id
    ORDER BY v.created_at DESC, v.id LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE FUNCTION public.set_ride_review_hidden(p_review_id UUID, p_hidden BOOLEAN, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_hidden IS NULL OR length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_reviews SET is_hidden = p_hidden WHERE id = p_review_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, CASE WHEN p_hidden THEN 'HIDE_REVIEW' ELSE 'SHOW_REVIEW' END, p_review_id::text, jsonb_build_object('reason', trim(p_reason)));
  RETURN jsonb_build_object('id', p_review_id, 'is_hidden', p_hidden);
END;
$$;

-- The public RideMate page says whether rides are open. Visitors may read these switches and nothing else.
GRANT SELECT (id, public_rides_enabled, bookings_enabled, chat_enabled, live_location_enabled) ON public.ride_feature_flags TO anon;
CREATE POLICY ride_feature_flags_visitor ON public.ride_feature_flags FOR SELECT TO anon USING (id = 1);

-- 6. Grants ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.requests_for_ride(UUID), private.limit_ride_places() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_ride_series(UUID, TEXT), public.get_requests_for_ride(UUID), public.invite_ride_request(UUID, UUID),
  public.get_my_ride_invites(), public.get_ride_admin_reviews(INTEGER), public.set_ride_review_hidden(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_ride_series(UUID, TEXT), public.get_requests_for_ride(UUID), public.invite_ride_request(UUID, UUID),
  public.get_my_ride_invites(), public.get_ride_admin_reviews(INTEGER), public.set_ride_review_hidden(UUID, BOOLEAN, TEXT) TO authenticated;
