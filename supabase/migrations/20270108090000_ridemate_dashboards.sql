-- RideMate dashboards: what the member and reviewer screens need. Nothing here opens rides or payments.

-- 1. Requests keep what the passenger chose, and drivers only see requests that fit ----------------
ALTER TABLE public.ride_request_invites ADD COLUMN declined_at TIMESTAMPTZ;

DROP FUNCTION public.create_passenger_ride_request(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, TEXT);
CREATE FUNCTION public.create_passenger_ride_request(
  p_pickup_name TEXT, p_pickup_address TEXT, p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_name TEXT, p_dest_address TEXT, p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_desired_departure_at TIMESTAMPTZ,
  p_required_seats INTEGER DEFAULT 1,
  p_flex_minutes INTEGER DEFAULT 30,
  p_visibility TEXT DEFAULT 'PUBLIC',
  p_vehicle TEXT DEFAULT NULL,          -- NULL (any), 'motorcycle', 'scooter' or 'car'
  p_max_walking_meters INTEGER DEFAULT 5000,
  p_luggage TEXT DEFAULT 'none',
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('public');
  IF NOT private.ride_access_allowed() OR p_visibility IS DISTINCT FROM 'PUBLIC' THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership and public visibility required';
  END IF;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  IF p_desired_departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Future departure required' USING ERRCODE = 'P0001'; END IF;
  IF p_vehicle IS NOT NULL AND p_vehicle NOT IN ('motorcycle', 'scooter', 'car') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown vehicle type' USING ERRCODE = 'P0001'; END IF;
  IF length(p_notes) > 300 THEN RAISE EXCEPTION 'VALIDATION_ERROR: The note is too long' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_uid::text, 0));
  IF (SELECT count(*) FROM public.ride_passenger_requests WHERE passenger_id = v_uid AND status = 'OPEN' AND expires_at > now()) >= 10 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can keep 10 open requests' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_passenger_requests (
    passenger_id, pickup_name, pickup_address, pickup_lat, pickup_lon,
    destination_name, destination_address, destination_lat, destination_lon,
    desired_departure_at, required_seats, flex_minutes, visibility, expires_at,
    preferred_vehicle_category, max_walking_meters, luggage_allowance, notes
  ) VALUES (
    v_uid, trim(p_pickup_name), trim(p_pickup_address), p_pickup_lat, p_pickup_lon,
    trim(p_dest_name), trim(p_dest_address), p_dest_lat, p_dest_lon,
    p_desired_departure_at, p_required_seats, p_flex_minutes, p_visibility, p_desired_departure_at + interval '2 hours',
    p_vehicle, p_max_walking_meters, p_luggage, nullif(trim(p_notes), '')
  ) RETURNING id INTO v_id;
  RETURN jsonb_build_object('request_id', v_id, 'status', 'OPEN');
END;
$$;

CREATE FUNCTION private.ride_vehicle_group(p_type TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_type IN ('motorcycle', 'electric_motorcycle') THEN 'motorcycle' WHEN p_type IN ('scooter', 'electric_scooter') THEN 'scooter' ELSE 'car' END;
$$;

-- As before, and now also: the walk the passenger accepts, the vehicle they want and room for their luggage.
CREATE OR REPLACE FUNCTION private.requests_for_ride(p_ride_id UUID)
RETURNS TABLE (request_id UUID, passenger_id UUID, seats INTEGER, wanted_at TIMESTAMPTZ, pickup_m DOUBLE PRECISION, drop_m DOUBLE PRECISION, trip_km NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT q.id, q.passenger_id, q.required_seats, q.desired_departure_at, x.pickup_m, x.drop_m, round((r.route_distance_meters * (x.t - x.f))::numeric / 1000)
  FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id JOIN public.ride_vehicles v ON v.id = r.vehicle_id
  JOIN public.ride_passenger_requests q ON q.status = 'OPEN' AND q.visibility = 'PUBLIC' AND q.expires_at > now() AND q.passenger_id <> r.rider_id
  CROSS JOIN LATERAL (SELECT
    extensions.ST_Distance(g.route_line, q.pickup_point) AS pickup_m, extensions.ST_Distance(g.route_line, q.destination_point) AS drop_m,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.pickup_point::extensions.geometry) AS f,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.destination_point::extensions.geometry) AS t) x
  WHERE r.id = p_ride_id AND r.rider_id = auth.uid() AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND extensions.ST_DWithin(g.route_line, q.pickup_point, 5000) AND extensions.ST_DWithin(g.route_line, q.destination_point, 5000)
    AND greatest(x.pickup_m, x.drop_m) <= q.max_walking_meters
    AND (q.preferred_vehicle_category IS NULL OR q.preferred_vehicle_category = private.ride_vehicle_group(v.vehicle_type))
    AND array_position(ARRAY['none', 'small', 'medium', 'large'], q.luggage_allowance) <= array_position(ARRAY['none', 'small', 'medium', 'large'], r.luggage_allowance)
    AND x.f < x.t AND q.required_seats <= private.ride_free_seats(r.id, x.f, x.t)
    AND r.departure_at BETWEEN q.desired_departure_at - make_interval(mins => greatest(60, q.flex_minutes))
      AND q.desired_departure_at + make_interval(mins => greatest(60, q.flex_minutes))
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
    AND EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = q.passenger_id AND m.membership_status = 'active');
$$;

CREATE OR REPLACE FUNCTION public.get_requests_for_ride(p_ride_id UUID)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  RETURN QUERY SELECT jsonb_build_object('request_id', q.request_id, 'seats', q.seats, 'wanted_at', q.wanted_at, 'trip_km', q.trip_km,
      'pickup_walk_meters', round(q.pickup_m / 500) * 500, 'drop_walk_meters', round(q.drop_m / 500) * 500,
      'luggage', p.luggage_allowance, 'notes', p.notes, 'flex_minutes', p.flex_minutes,
      'passenger', private.ride_public_person(q.passenger_id),
      'invited', i.request_id IS NOT NULL, 'declined', i.declined_at IS NOT NULL)
    FROM private.requests_for_ride(p_ride_id) q JOIN public.ride_passenger_requests p ON p.id = q.request_id
    LEFT JOIN public.ride_request_invites i ON i.request_id = q.request_id AND i.ride_id = p_ride_id
    ORDER BY i.declined_at IS NOT NULL, q.wanted_at, q.request_id LIMIT 25;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_invites()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('request_id', i.request_id, 'ride_id', r.id, 'ride_reference', r.ride_reference, 'departure_at', r.departure_at,
    'pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'invited_at', i.created_at,
    'vehicle_type', v.vehicle_type, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model,
    'remaining_seats', private.ride_free_seats(r.id, 0, 1), 'instant_booking', r.instant_booking,
    'driver', private.ride_public_person(r.rider_id))
  FROM public.ride_request_invites i JOIN public.ride_passenger_requests q ON q.id = i.request_id JOIN public.rides r ON r.id = i.ride_id
  JOIN public.ride_vehicles v ON v.id = r.vehicle_id
  WHERE q.passenger_id = auth.uid() AND q.status = 'OPEN' AND i.declined_at IS NULL AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
  ORDER BY r.departure_at LIMIT 20;
$$;

CREATE FUNCTION public.decline_ride_invite(p_request_id UUID, p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r RECORD;
BEGIN
  UPDATE public.ride_request_invites i SET declined_at = now()
  FROM public.ride_passenger_requests q, public.rides r
  WHERE i.request_id = p_request_id AND i.ride_id = p_ride_id AND i.declined_at IS NULL
    AND q.id = i.request_id AND q.passenger_id = auth.uid() AND r.id = i.ride_id
  RETURNING r.rider_id, r.ride_reference INTO v_r;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This invitation is no longer open' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_notify(v_r.rider_id, 'INVITE_DECLINED', 'Invitation declined', 'A passenger you invited to ride ' || v_r.ride_reference || ' will not join this time.');
  RETURN jsonb_build_object('declined', true);
END;
$$;

-- 2. Tell members when a reviewer has decided --------------------------------------------------------
CREATE FUNCTION private.notify_ride_review()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_what TEXT; v_owner UUID; v_status TEXT; v_reason TEXT; v_ok BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'ride_members' THEN
    IF NEW.membership_status = OLD.membership_status OR NEW.membership_status NOT IN ('active', 'rejected', 'suspended') THEN RETURN NULL; END IF;
    v_what := 'RideMate membership'; v_owner := NEW.user_id; v_status := NEW.membership_status;
    v_reason := CASE WHEN v_status = 'suspended' THEN NEW.suspension_reason END;
  ELSIF TG_TABLE_NAME = 'ride_vehicles' THEN
    IF NEW.verification_status = OLD.verification_status OR NEW.verification_status NOT IN ('approved', 'rejected') THEN RETURN NULL; END IF;
    v_what := NEW.manufacturer || ' ' || NEW.model; v_owner := NEW.owner_id; v_status := NEW.verification_status; v_reason := CASE WHEN v_status = 'rejected' THEN NEW.rejection_reason END;
  ELSE
    IF NEW.status = OLD.status OR NEW.status NOT IN ('approved', 'rejected', 'expired') THEN RETURN NULL; END IF;
    v_what := CASE NEW.doc_category WHEN 'identity_age' THEN 'identity and age proof' WHEN 'driving_licence' THEN 'driving licence' WHEN 'rc' THEN 'registration certificate'
      WHEN 'insurance' THEN 'insurance' WHEN 'pollution' THEN 'pollution certificate' WHEN 'vehicle_photo' THEN 'vehicle photo' ELSE 'document' END;
    v_owner := NEW.owner_id; v_status := NEW.status; v_reason := CASE WHEN v_status = 'rejected' THEN NEW.rejection_reason END;
  END IF;
  v_ok := v_status IN ('active', 'approved');
  PERFORM private.ride_notify(v_owner, CASE WHEN v_ok THEN 'REVIEW_APPROVED' ELSE 'REVIEW_NEEDS_ACTION' END,
    CASE v_status WHEN 'active' THEN 'Membership approved' WHEN 'approved' THEN 'Approved' WHEN 'expired' THEN 'Document expired' WHEN 'suspended' THEN 'Membership suspended' ELSE 'Changes needed' END,
    'Your ' || v_what || CASE v_status WHEN 'active' THEN ' is active.' WHEN 'approved' THEN ' is approved.' WHEN 'expired' THEN ' has expired. Please upload a new one.'
      WHEN 'suspended' THEN ' is suspended.' ELSE ' was not approved.' END || coalesce(' Reason: ' || nullif(trim(v_reason), ''), ''));
  RETURN NULL;
END;
$$;
CREATE TRIGGER ride_members_review_notice AFTER UPDATE OF membership_status ON public.ride_members FOR EACH ROW EXECUTE FUNCTION private.notify_ride_review();
CREATE TRIGGER ride_vehicles_review_notice AFTER UPDATE OF verification_status ON public.ride_vehicles FOR EACH ROW EXECUTE FUNCTION private.notify_ride_review();
CREATE TRIGGER ride_documents_review_notice AFTER UPDATE OF status ON public.ride_documents FOR EACH ROW EXECUTE FUNCTION private.notify_ride_review();

-- A new document puts a refused member or vehicle back in the review queue. It never approves anything.
CREATE FUNCTION private.requeue_ride_review()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NULL; END IF;
  IF NEW.doc_category = 'identity_age' THEN
    UPDATE public.ride_members SET identity_verification_status = 'pending', membership_status = CASE WHEN membership_status = 'rejected' THEN 'pending' ELSE membership_status END, updated_at = now()
    WHERE user_id = NEW.owner_id AND membership_status IN ('pending', 'rejected') AND identity_verification_status <> 'approved';
  ELSIF NEW.vehicle_id IS NOT NULL THEN
    UPDATE public.ride_vehicles SET verification_status = 'pending', updated_at = now()
    WHERE id = NEW.vehicle_id AND owner_id = NEW.owner_id AND verification_status = 'rejected';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ride_documents_requeue AFTER INSERT ON public.ride_documents FOR EACH ROW EXECUTE FUNCTION private.requeue_ride_review();

-- 3. Member dashboards ----------------------------------------------------------------------------------
CREATE FUNCTION public.get_my_ride_counts()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'notifications', (SELECT count(*) FROM public.ride_notifications WHERE user_id = auth.uid() AND NOT is_read),
    'messages', (SELECT count(*) FROM public.ride_messages m JOIN public.ride_bookings b ON b.id = m.booking_id JOIN public.rides r ON r.id = b.ride_id
      WHERE auth.uid() IN (b.passenger_id, r.rider_id) AND m.sender_id <> auth.uid() AND m.read_at IS NULL),
    'booking_requests', (SELECT count(*) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE r.rider_id = auth.uid() AND b.status = 'REQUESTED' AND b.expires_at > now()),
    'invites', (SELECT count(*) FROM public.get_my_ride_invites())
  ) WHERE auth.uid() IS NOT NULL;
$$;

CREATE FUNCTION public.get_my_ride_conversations(p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('booking_id', b.id, 'booking_reference', b.booking_reference, 'status', b.status,
    'role', CASE WHEN r.rider_id = auth.uid() THEN 'driver' ELSE 'passenger' END,
    'pickup_name', b.pickup_name, 'drop_name', b.drop_name, 'departure_at', r.departure_at,
    'other', private.ride_public_person(CASE WHEN r.rider_id = auth.uid() THEN b.passenger_id ELSE r.rider_id END),
    'last_body', l.body, 'last_at', l.created_at, 'last_mine', l.sender_id = auth.uid(),
    'unread', (SELECT count(*) FROM public.ride_messages m WHERE m.booking_id = b.id AND m.sender_id <> auth.uid() AND m.read_at IS NULL))
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
  LEFT JOIN LATERAL (SELECT m.body, m.created_at, m.sender_id FROM public.ride_messages m WHERE m.booking_id = b.id ORDER BY m.created_at DESC, m.id LIMIT 1) l ON true
  WHERE auth.uid() IN (b.passenger_id, r.rider_id) AND (l.created_at IS NOT NULL OR b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'))
  ORDER BY coalesce(l.created_at, b.updated_at) DESC, b.id LIMIT 30 OFFSET greatest(0, p_offset);
$$;

-- What happened to a booking, for the two people in it. Says who acted, never their account id.
CREATE FUNCTION public.get_ride_booking_timeline(p_booking_id UUID)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('status', e.new_status, 'at', e.created_at,
    'by', CASE WHEN e.actor_id = auth.uid() THEN 'you' WHEN e.actor_id IS NULL OR e.actor_id NOT IN (b.passenger_id, r.rider_id) THEN 'yatrasetu' WHEN e.actor_id = r.rider_id THEN 'driver' ELSE 'passenger' END)
  FROM public.ride_booking_events e JOIN public.ride_bookings b ON b.id = e.booking_id JOIN public.rides r ON r.id = b.ride_id
  WHERE e.booking_id = p_booking_id AND auth.uid() IN (b.passenger_id, r.rider_id) ORDER BY e.created_at, e.id;
$$;

-- Reviews about me, under the same rule as the public rating: hidden until I have reviewed too, or a week has passed.
CREATE FUNCTION public.get_my_ride_reviews(p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', v.id, 'rating', v.rating, 'comment', v.comment, 'created_at', v.created_at,
    'as', CASE WHEN r.rider_id = auth.uid() THEN 'driver' ELSE 'passenger' END, 'pickup_name', b.pickup_name, 'drop_name', b.drop_name)
  FROM public.ride_reviews v JOIN public.ride_bookings b ON b.id = v.booking_id JOIN public.rides r ON r.id = b.ride_id
  WHERE v.reviewee_id = auth.uid() AND NOT v.is_hidden
    AND (v.created_at < now() - interval '7 days' OR EXISTS (SELECT 1 FROM public.ride_reviews o WHERE o.booking_id = v.booking_id AND o.reviewer_id = auth.uid()))
  ORDER BY v.created_at DESC, v.id LIMIT 30 OFFSET greatest(0, p_offset);
$$;

CREATE FUNCTION public.get_my_ride_blocks()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('user_id', b.blocked_id, 'blocked_at', b.created_at, 'name', coalesce(split_part(trim(m.display_name), ' ', 1), 'Member'))
  FROM public.ride_blocks b LEFT JOIN public.ride_members m ON m.user_id = b.blocked_id WHERE b.blocker_id = auth.uid() ORDER BY b.created_at DESC LIMIT 100;
$$;
CREATE FUNCTION public.unblock_ride_member(p_user_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.ride_blocks WHERE blocker_id = auth.uid() AND blocked_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('unblocked', true);
END;
$$;

-- Saved routes, private to each member like saved places.
CREATE TABLE public.ride_saved_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 40),
  from_place JSONB NOT NULL CHECK (jsonb_typeof(from_place) = 'object' AND length(from_place::text) <= 1200 AND (from_place->>'lat')::numeric BETWEEN 6 AND 37.6 AND (from_place->>'lon')::numeric BETWEEN 68 AND 97.6),
  to_place JSONB NOT NULL CHECK (jsonb_typeof(to_place) = 'object' AND length(to_place::text) <= 1200 AND (to_place->>'lat')::numeric BETWEEN 6 AND 37.6 AND (to_place->>'lon')::numeric BETWEEN 68 AND 97.6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_saved_routes_user ON public.ride_saved_routes (user_id);
ALTER TABLE public.ride_saved_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_saved_routes FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.ride_saved_routes TO authenticated;
GRANT INSERT (user_id, label, from_place, to_place) ON public.ride_saved_routes TO authenticated;
CREATE POLICY ride_saved_routes_own ON public.ride_saved_routes FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE FUNCTION private.limit_ride_routes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM auth.uid() THEN RETURN NEW; END IF; -- the policy refuses it
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_routes:' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM public.ride_saved_routes WHERE user_id = NEW.user_id) >= 5 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can save up to 5 routes' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_routes_limit BEFORE INSERT ON public.ride_saved_routes FOR EACH ROW EXECUTE FUNCTION private.limit_ride_routes();

-- 4. Discovery ----------------------------------------------------------------------------------------------
-- Routes offered by at least three different drivers in 90 days, so one person's habit is never shown. Empty while rides are off.
CREATE FUNCTION public.get_popular_ride_routes()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'rides', count(*),
    'pickup_lat', round(avg(r.pickup_lat)::numeric, 2), 'pickup_lon', round(avg(r.pickup_lon)::numeric, 2),
    'dest_lat', round(avg(r.destination_lat)::numeric, 2), 'dest_lon', round(avg(r.destination_lon)::numeric, 2))
  FROM public.rides r
  WHERE r.status IN ('PUBLISHED', 'FULL', 'IN_PROGRESS', 'COMPLETED') AND r.visibility = 'PUBLIC' AND r.departure_at > now() - interval '90 days'
    AND EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.public_rides_enabled AND NOT f.maintenance_mode)
  GROUP BY r.pickup_name, r.destination_name HAVING count(DISTINCT r.rider_id) >= 3
  ORDER BY count(*) DESC, r.pickup_name LIMIT 6;
$$;

-- Rides starting within 10 km in the next two days. Same gate as search: verified members, and only while rides are on.
CREATE FUNCTION public.get_nearby_rides(p_lat DOUBLE PRECISION, p_lon DOUBLE PRECISION)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH near AS (
    SELECT r.*, extensions.ST_Distance(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography) AS m
    FROM public.rides r
    WHERE private.ride_access_allowed() AND r.status = 'PUBLISHED' AND r.visibility = 'PUBLIC' AND r.rider_id <> auth.uid()
      AND r.departure_at > now() AND r.departure_at < now() + interval '48 hours'
      AND extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography, 10000)
  )
  SELECT jsonb_build_object('ride_id', n.id, 'pickup_name', n.pickup_name, 'destination_name', n.destination_name, 'departure_at', n.departure_at,
    'remaining_seats', private.ride_free_seats(n.id, 0, 1), 'pickup_walk_meters', round(n.m / 500) * 500, 'vehicle_type', v.vehicle_type, 'manufacturer', v.manufacturer, 'model', v.model,
    'driver', private.ride_public_person(n.rider_id))
  FROM near n JOIN public.ride_vehicles v ON v.id = n.vehicle_id
  WHERE NOT private.ride_blocked(auth.uid(), n.rider_id) AND private.ride_free_seats(n.id, 0, 1) > 0
    AND private.ride_driver_ready(n.rider_id, n.vehicle_id, (n.departure_at AT TIME ZONE 'Asia/Kolkata')::date)
  ORDER BY n.departure_at, n.id LIMIT 6;
$$;

-- 5. Reviewer screens ------------------------------------------------------------------------------------------
-- One list for each section: 30 rows a page, newest first, with a status, a search text and a date range (dates in India time).
CREATE FUNCTION public.get_ride_admin_list(p_kind TEXT, p_status TEXT DEFAULT NULL, p_search TEXT DEFAULT NULL, p_from DATE DEFAULT NULL, p_to DATE DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_q TEXT := nullif(trim(p_search), '');
  v_like TEXT := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_a TIMESTAMPTZ := coalesce(p_from::timestamp AT TIME ZONE 'Asia/Kolkata', '-infinity');
  v_z TIMESTAMPTZ := coalesce((p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata', 'infinity');
  v_o INTEGER := greatest(0, p_offset);
BEGIN
  PERFORM private.require_ride_admin();
  IF p_kind IN ('members', 'drivers') THEN
    RETURN QUERY SELECT jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'phone', p.phone, 'status', m.membership_status, 'identity', m.identity_verification_status,
        'phone_verified', m.phone_verified_at IS NOT NULL, 'created_at', m.created_at,
        'pending_documents', (SELECT count(*) FROM public.ride_documents d WHERE d.owner_id = m.user_id AND d.status = 'pending'),
        'vehicles', (SELECT count(*) FROM public.ride_vehicles v WHERE v.owner_id = m.user_id AND v.is_active),
        'driver_ready', EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = m.user_id AND private.ride_driver_ready(m.user_id, v.id, (now() AT TIME ZONE 'Asia/Kolkata')::date)))
      FROM public.ride_members m LEFT JOIN public.profiles p ON p.id = m.user_id
      WHERE (p_status IS NULL OR m.membership_status = p_status) AND (v_q IS NULL OR m.display_name ILIKE v_like OR p.phone LIKE v_like)
        AND m.created_at >= v_a AND m.created_at < v_z
        AND (p_kind = 'members' OR EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = m.user_id))
      ORDER BY m.created_at DESC, m.user_id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'vehicles' THEN
    RETURN QUERY SELECT jsonb_build_object('id', v.id, 'user_id', v.owner_id, 'owner', m.display_name, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model, 'vehicle_type', v.vehicle_type,
        'registration', v.registration_number, 'capacity', v.registered_seating_capacity, 'fuel', v.fuel_type, 'status', v.verification_status, 'is_active', v.is_active, 'reason', v.rejection_reason, 'created_at', v.created_at)
      FROM public.ride_vehicles v LEFT JOIN public.ride_members m ON m.user_id = v.owner_id
      WHERE (p_status IS NULL OR v.verification_status = p_status) AND (v_q IS NULL OR m.display_name ILIKE v_like OR v.model ILIKE v_like OR v.registration_number LIKE upper(replace(v_like, ' ', '')))
        AND v.created_at >= v_a AND v.created_at < v_z
      ORDER BY v.created_at DESC, v.id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'documents' THEN
    RETURN QUERY SELECT jsonb_build_object('id', d.id, 'user_id', d.owner_id, 'owner', m.display_name, 'category', d.doc_category, 'status', d.status, 'expires_at', d.expires_at, 'reason', d.rejection_reason,
        'mime_type', d.mime_type, 'vehicle', v.manufacturer || ' ' || v.model, 'registration', v.registration_number, 'created_at', d.created_at)
      FROM public.ride_documents d LEFT JOIN public.ride_members m ON m.user_id = d.owner_id LEFT JOIN public.ride_vehicles v ON v.id = d.vehicle_id
      WHERE (CASE WHEN p_status = 'expiring' THEN d.status = 'approved' AND d.expires_at <= current_date + 30 ELSE p_status IS NULL OR d.status = p_status END)
        AND (v_q IS NULL OR m.display_name ILIKE v_like OR replace(d.doc_category, '_', ' ') ILIKE v_like OR v.registration_number LIKE upper(replace(v_like, ' ', '')))
        AND d.created_at >= v_a AND d.created_at < v_z
      -- The oldest waiting document comes first, so nobody is forgotten.
      ORDER BY CASE WHEN d.status = 'pending' THEN d.created_at END, d.created_at DESC, d.id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'rides' THEN
    RETURN QUERY SELECT jsonb_build_object('id', r.id, 'reference', r.ride_reference, 'status', r.status, 'user_id', r.rider_id, 'driver', m.display_name,
        'pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'departure_at', r.departure_at, 'vehicle_type', v.vehicle_type, 'seats_offered', r.seats_offered, 'reserved_seats', r.reserved_seats)
      FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id LEFT JOIN public.ride_members m ON m.user_id = r.rider_id
      WHERE (p_status IS NULL OR r.status = p_status) AND r.departure_at >= v_a AND r.departure_at < v_z
        AND (v_q IS NULL OR r.ride_reference = upper(v_q) OR m.display_name ILIKE v_like OR r.pickup_name ILIKE v_like OR r.destination_name ILIKE v_like
          OR EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id AND b.booking_reference = upper(v_q)))
      ORDER BY r.departure_at DESC, r.id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'bookings' THEN
    RETURN QUERY SELECT jsonb_build_object('id', b.id, 'reference', b.booking_reference, 'ride_reference', r.ride_reference, 'status', b.status, 'reason', b.status_reason, 'seats', b.seats, 'passenger', a.display_name, 'driver', m.display_name,
        'pickup_name', b.pickup_name, 'destination_name', b.drop_name, 'departure_at', r.departure_at, 'created_at', b.created_at)
      FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_members a ON a.user_id = b.passenger_id LEFT JOIN public.ride_members m ON m.user_id = r.rider_id
      WHERE (p_status IS NULL OR b.status = p_status) AND b.created_at >= v_a AND b.created_at < v_z
        AND (v_q IS NULL OR upper(v_q) IN (b.booking_reference, r.ride_reference) OR a.display_name ILIKE v_like OR m.display_name ILIKE v_like)
      ORDER BY b.created_at DESC, b.id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'requests' THEN
    RETURN QUERY SELECT jsonb_build_object('id', q.id, 'passenger', m.display_name, 'status', CASE WHEN q.status = 'OPEN' AND q.expires_at <= now() THEN 'EXPIRED' ELSE q.status END,
        'pickup_name', q.pickup_name, 'destination_name', q.destination_name, 'departure_at', q.desired_departure_at, 'seats', q.required_seats, 'created_at', q.created_at,
        'invites', (SELECT count(*) FROM public.ride_request_invites i WHERE i.request_id = q.id))
      FROM public.ride_passenger_requests q LEFT JOIN public.ride_members m ON m.user_id = q.passenger_id
      WHERE (p_status IS NULL OR CASE WHEN q.status = 'OPEN' AND q.expires_at <= now() THEN 'EXPIRED' ELSE q.status END = p_status) AND q.created_at >= v_a AND q.created_at < v_z
        AND (v_q IS NULL OR m.display_name ILIKE v_like OR q.pickup_name ILIKE v_like OR q.destination_name ILIKE v_like)
      ORDER BY q.created_at DESC, q.id LIMIT 30 OFFSET v_o;
  ELSIF p_kind = 'audit' THEN
    RETURN QUERY SELECT jsonb_build_object('id', x.id, 'action', x.action, 'actor', p.full_name, 'target', coalesce(m.display_name, x.target), 'reason', x.reason, 'created_at', x.created_at)
      FROM (SELECT t.id, t.action, t.actor_id, t.target_user_id, t.entity_type AS target, t.reason, t.created_at FROM public.ride_verification_audit t
        UNION ALL SELECT s.id, s.action, s.actor_id, NULL, s.target, coalesce(s.details->>'reason', s.details->>'note'), s.created_at FROM public.ride_admin_audit s) x
      LEFT JOIN public.profiles p ON p.id = x.actor_id LEFT JOIN public.ride_members m ON m.user_id = x.target_user_id
      WHERE x.created_at >= v_a AND x.created_at < v_z AND (v_q IS NULL OR replace(x.action, '_', ' ') ILIKE v_like OR p.full_name ILIKE v_like OR m.display_name ILIKE v_like)
      ORDER BY x.created_at DESC, x.id LIMIT 30 OFFSET v_o;
  ELSE
    RAISE EXCEPTION 'VALIDATION_ERROR: Unknown list' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- Everything about one member on one screen, so a decision is never made without the documents.
CREATE FUNCTION public.get_ride_admin_member(p_user_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_out JSONB;
BEGIN
  PERFORM private.require_ride_admin();
  SELECT jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'phone', p.phone, 'phone_verified_at', m.phone_verified_at, 'status', m.membership_status, 'identity', m.identity_verification_status,
      'suspension_reason', m.suspension_reason, 'created_at', m.created_at, 'person', private.ride_public_person(m.user_id),
      'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'category', d.doc_category, 'status', d.status, 'expires_at', d.expires_at, 'reason', d.rejection_reason, 'mime_type', d.mime_type,
          'vehicle_id', d.vehicle_id, 'created_at', d.created_at) ORDER BY d.created_at DESC), '[]'::jsonb) FROM public.ride_documents d WHERE d.owner_id = m.user_id AND d.status <> 'replaced'),
      'vehicles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model, 'vehicle_type', v.vehicle_type, 'registration', v.registration_number,
          'status', v.verification_status, 'is_active', v.is_active, 'reason', v.rejection_reason, 'ready', private.ride_driver_ready(m.user_id, v.id, (now() AT TIME ZONE 'Asia/Kolkata')::date)) ORDER BY v.created_at DESC), '[]'::jsonb)
        FROM public.ride_vehicles v WHERE v.owner_id = m.user_id),
      'reports', (SELECT count(*) FROM public.ride_safety_reports s WHERE s.reported_id = m.user_id),
      'history', (SELECT coalesce(jsonb_agg(h ORDER BY h.created_at DESC), '[]'::jsonb) FROM (SELECT a.action, a.reason, a.created_at FROM public.ride_verification_audit a WHERE a.target_user_id = m.user_id ORDER BY a.created_at DESC LIMIT 20) h))
    INTO v_out FROM public.ride_members m LEFT JOIN public.profiles p ON p.id = m.user_id WHERE m.user_id = p_user_id;
  IF v_out IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN v_out;
END;
$$;

-- Counts for a chosen period, and what is waiting now.
CREATE FUNCTION public.get_ride_admin_metrics(p_from DATE, p_to DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_a TIMESTAMPTZ := p_from::timestamp AT TIME ZONE 'Asia/Kolkata'; v_z TIMESTAMPTZ := (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';
BEGIN
  PERFORM private.require_ride_admin();
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 366 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose up to one year' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object(
    'waiting', jsonb_build_object(
      'members', (SELECT count(*) FROM public.ride_members WHERE membership_status = 'pending'),
      'vehicles', (SELECT count(*) FROM public.ride_vehicles WHERE verification_status = 'pending' AND is_active),
      'documents', (SELECT count(*) FROM public.ride_documents WHERE status = 'pending'),
      'expiring', (SELECT count(*) FROM public.ride_documents WHERE status = 'approved' AND expires_at <= current_date + 30),
      'reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW')),
      'urgent', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW') AND category = 'sos'),
      'oldest_document_at', (SELECT min(created_at) FROM public.ride_documents WHERE status = 'pending')),
    'period', jsonb_build_object(
      'new_members', (SELECT count(*) FROM public.ride_members WHERE created_at >= v_a AND created_at < v_z),
      'rides', (SELECT count(*) FROM public.rides WHERE status <> 'DRAFT' AND departure_at >= v_a AND departure_at < v_z),
      'completed_rides', (SELECT count(*) FROM public.rides WHERE status = 'COMPLETED' AND departure_at >= v_a AND departure_at < v_z),
      'cancelled_rides', (SELECT count(*) FROM public.rides WHERE status = 'CANCELLED' AND departure_at >= v_a AND departure_at < v_z),
      'requests', (SELECT count(*) FROM public.ride_passenger_requests WHERE created_at >= v_a AND created_at < v_z),
      'bookings', (SELECT count(*) FROM public.ride_bookings WHERE created_at >= v_a AND created_at < v_z),
      'accepted', (SELECT count(*) FROM public.ride_bookings b WHERE b.created_at >= v_a AND b.created_at < v_z AND EXISTS (SELECT 1 FROM public.ride_booking_events e WHERE e.booking_id = b.id AND e.new_status = 'CONFIRMED')),
      'reports', (SELECT count(*) FROM public.ride_safety_reports WHERE created_at >= v_a AND created_at < v_z)));
END;
$$;

-- 6. Who may call what ---------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION private.ride_vehicle_group(TEXT), private.notify_ride_review(), private.requeue_ride_review(), private.limit_ride_routes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_passenger_ride_request(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, TEXT, TEXT, INTEGER, TEXT, TEXT),
  public.decline_ride_invite(UUID, UUID), public.get_my_ride_counts(), public.get_my_ride_conversations(INTEGER), public.get_ride_booking_timeline(UUID), public.get_my_ride_reviews(INTEGER),
  public.get_my_ride_blocks(), public.unblock_ride_member(UUID), public.get_nearby_rides(DOUBLE PRECISION, DOUBLE PRECISION), public.get_popular_ride_routes(),
  public.get_ride_admin_list(TEXT, TEXT, TEXT, DATE, DATE, INTEGER), public.get_ride_admin_member(UUID), public.get_ride_admin_metrics(DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_passenger_ride_request(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, TEXT, TEXT, INTEGER, TEXT, TEXT),
  public.decline_ride_invite(UUID, UUID), public.get_my_ride_counts(), public.get_my_ride_conversations(INTEGER), public.get_ride_booking_timeline(UUID), public.get_my_ride_reviews(INTEGER),
  public.get_my_ride_blocks(), public.unblock_ride_member(UUID), public.get_nearby_rides(DOUBLE PRECISION, DOUBLE PRECISION), public.get_popular_ride_routes(),
  public.get_ride_admin_list(TEXT, TEXT, TEXT, DATE, DATE, INTEGER), public.get_ride_admin_member(UUID), public.get_ride_admin_metrics(DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_popular_ride_routes() TO anon;
