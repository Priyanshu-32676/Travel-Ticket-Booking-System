-- 20261230164348_ridemate_core_rides.sql
-- Phase 12C.2: YatraSetu RideMate Ride Publishing & Geospatial Matching Backend

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

CREATE OR REPLACE FUNCTION private.ride_access_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.public_rides_enabled AND NOT f.maintenance_mode)
    AND coalesce((public.get_ride_eligibility()->>'passenger_eligible')::boolean, false);
$$;
REVOKE ALL ON FUNCTION private.ride_access_allowed() FROM PUBLIC, anon, authenticated;

-- 1. Rides
CREATE TABLE public.rides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_reference TEXT NOT NULL UNIQUE DEFAULT ('RM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  rider_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.ride_vehicles(id),
  pickup_name TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lon DOUBLE PRECISION NOT NULL CHECK (pickup_lon BETWEEN -180 AND 180),
  pickup_city TEXT NULL,
  pickup_state TEXT NULL,
  pickup_point geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(pickup_lon, pickup_lat), 4326)::geography) STORED,
  destination_name TEXT NOT NULL,
  destination_address TEXT NOT NULL,
  destination_lat DOUBLE PRECISION NOT NULL CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lon DOUBLE PRECISION NOT NULL CHECK (destination_lon BETWEEN -180 AND 180),
  destination_city TEXT NULL,
  destination_state TEXT NULL,
  destination_point geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(destination_lon, destination_lat), 4326)::geography) STORED,
  departure_at TIMESTAMPTZ NOT NULL,
  estimated_arrival_at TIMESTAMPTZ NULL,
  route_distance_meters INTEGER NULL CHECK (route_distance_meters IS NULL OR route_distance_meters > 0),
  route_duration_seconds INTEGER NULL CHECK (route_duration_seconds IS NULL OR route_duration_seconds > 0),
  existing_occupants INTEGER NOT NULL DEFAULT 1 CHECK (existing_occupants >= 1),
  seats_offered INTEGER NOT NULL CHECK (seats_offered >= 1),
  reserved_seats INTEGER NOT NULL DEFAULT 0 CHECK (reserved_seats >= 0),
  waiting_time_minutes INTEGER NOT NULL DEFAULT 10 CHECK (waiting_time_minutes BETWEEN 0 AND 60),
  max_detour_meters INTEGER NOT NULL DEFAULT 0 CHECK (max_detour_meters IN (0, 500, 1000, 2000, 5000)),
  luggage_allowance TEXT NOT NULL DEFAULT 'small' CHECK (luggage_allowance IN ('none', 'small', 'medium', 'large')),
  helmet_available BOOLEAN NOT NULL DEFAULT false,
  notes TEXT NULL,
  visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC', 'COLLEGE_ONLY', 'PRIVATE')),
  college_id UUID NULL REFERENCES public.ride_colleges(id),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
  cancellation_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rides_non_identical_endpoints CHECK (pickup_lat <> destination_lat OR pickup_lon <> destination_lon),
  CONSTRAINT rides_reserved_lte_offered CHECK (reserved_seats <= seats_offered)
);

CREATE INDEX idx_rides_pickup_gist ON public.rides USING GIST (pickup_point);
CREATE INDEX idx_rides_dest_gist ON public.rides USING GIST (destination_point);
CREATE INDEX idx_rides_status_dep ON public.rides (status, departure_at);

ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rides FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.rides TO authenticated;
CREATE POLICY rides_select ON public.rides FOR SELECT TO authenticated
  USING (rider_id = auth.uid() OR private.is_admin());

-- 2. Ordered Intermediate Stops
CREATE TABLE public.ride_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  stop_order INTEGER NOT NULL CHECK (stop_order >= 1),
  stop_name TEXT NOT NULL,
  stop_address TEXT NOT NULL,
  stop_lat DOUBLE PRECISION NOT NULL CHECK (stop_lat BETWEEN -90 AND 90),
  stop_lon DOUBLE PRECISION NOT NULL CHECK (stop_lon BETWEEN -180 AND 180),
  stop_point geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(stop_lon, stop_lat), 4326)::geography) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ride_id, stop_order)
);

CREATE INDEX idx_ride_stops_gist ON public.ride_stops USING GIST (stop_point);
ALTER TABLE public.ride_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_stops FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_stops TO authenticated;
CREATE POLICY ride_stops_select ON public.ride_stops FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND (r.rider_id = auth.uid())));

-- 3. Route Geometry
CREATE TABLE public.ride_route_geometry (
  ride_id UUID PRIMARY KEY REFERENCES public.rides(id) ON DELETE CASCADE,
  route_line geography(LineString, 4326) NOT NULL,
  is_provisional BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ride_route_geom_gist ON public.ride_route_geometry USING GIST (route_line);
ALTER TABLE public.ride_route_geometry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_route_geometry FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_route_geometry TO authenticated;
CREATE POLICY ride_route_geom_select ON public.ride_route_geometry FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND (r.rider_id = auth.uid())));

-- 4. Passenger Ride Requests
CREATE TABLE public.ride_passenger_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pickup_name TEXT NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lon DOUBLE PRECISION NOT NULL CHECK (pickup_lon BETWEEN -180 AND 180),
  pickup_point geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(pickup_lon, pickup_lat), 4326)::geography) STORED,
  destination_name TEXT NOT NULL,
  destination_address TEXT NOT NULL,
  destination_lat DOUBLE PRECISION NOT NULL CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lon DOUBLE PRECISION NOT NULL CHECK (destination_lon BETWEEN -180 AND 180),
  destination_point geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(destination_lon, destination_lat), 4326)::geography) STORED,
  desired_departure_at TIMESTAMPTZ NOT NULL,
  flex_minutes INTEGER NOT NULL DEFAULT 30 CHECK (flex_minutes BETWEEN 0 AND 180),
  required_seats INTEGER NOT NULL DEFAULT 1 CHECK (required_seats BETWEEN 1 AND 6),
  preferred_vehicle_category TEXT NULL,
  max_walking_meters INTEGER NOT NULL DEFAULT 500 CHECK (max_walking_meters BETWEEN 0 AND 5000),
  luggage_allowance TEXT NOT NULL DEFAULT 'small' CHECK (luggage_allowance IN ('none', 'small', 'medium', 'large')),
  visibility TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (visibility IN ('PUBLIC', 'COLLEGE_ONLY')),
  notes TEXT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CANCELLED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ride_req_pickup_gist ON public.ride_passenger_requests USING GIST (pickup_point);
CREATE INDEX idx_ride_req_dest_gist ON public.ride_passenger_requests USING GIST (destination_point);
ALTER TABLE public.ride_passenger_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_passenger_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_passenger_requests TO authenticated;
CREATE POLICY ride_req_select ON public.ride_passenger_requests FOR SELECT TO authenticated
  USING (passenger_id = auth.uid() OR private.is_admin());

-- 5. Private Ride Invitations
CREATE TABLE public.ride_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  invited_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ride_id, invited_user_id)
);

ALTER TABLE public.ride_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_invitations TO authenticated;
CREATE POLICY ride_inv_select ON public.ride_invitations FOR SELECT TO authenticated
  USING (invited_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.rider_id = auth.uid()));

-- 6. Ride Status History
CREATE TABLE public.ride_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  old_status TEXT NULL,
  new_status TEXT NOT NULL,
  changed_by UUID NOT NULL REFERENCES auth.users(id),
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_status_history TO authenticated;
CREATE POLICY ride_hist_select ON public.ride_status_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.rides r WHERE r.id = ride_id AND r.rider_id = auth.uid()) OR private.is_admin());

-- 7. Core Ride RPCs
CREATE OR REPLACE FUNCTION public.create_ride(
  p_vehicle_id UUID,
  p_pickup_name TEXT, p_pickup_address TEXT, p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_name TEXT, p_dest_address TEXT, p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_departure_at TIMESTAMPTZ,
  p_existing_occupants INTEGER,
  p_seats_offered INTEGER,
  p_max_detour_meters INTEGER DEFAULT 0,
  p_visibility TEXT DEFAULT 'PUBLIC',
  p_helmet_available BOOLEAN DEFAULT false
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_veh public.ride_vehicles%ROWTYPE;
  v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('public');
  IF NOT private.ride_access_allowed() OR p_visibility IS DISTINCT FROM 'PUBLIC' THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership and public visibility required';
  END IF;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  IF p_departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;

  SELECT * INTO v_veh FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = v_uid AND is_active = true;
  IF NOT FOUND OR v_veh.verification_status <> 'approved' THEN
    RAISE EXCEPTION 'FORBIDDEN_VEHICLE: Approved active vehicle required' USING ERRCODE = 'P0001';
  END IF;

  IF p_seats_offered > (v_veh.registered_seating_capacity - p_existing_occupants) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Offered seats exceed available vehicle capacity' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.rides (
    rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon,
    destination_name, destination_address, destination_lat, destination_lon,
    departure_at, existing_occupants, seats_offered, max_detour_meters, visibility, helmet_available, status
  ) VALUES (
    v_uid, p_vehicle_id, trim(p_pickup_name), trim(p_pickup_address), p_pickup_lat, p_pickup_lon,
    trim(p_dest_name), trim(p_dest_address), p_dest_lat, p_dest_lon,
    p_departure_at, p_existing_occupants, p_seats_offered, p_max_detour_meters, p_visibility, p_helmet_available, 'DRAFT'
  ) RETURNING id INTO v_id;

  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
  VALUES (v_id, NULL, 'DRAFT', v_uid, 'Ride draft created');

  RETURN jsonb_build_object('ride_id', v_id, 'status', 'DRAFT');
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_ride(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE;
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required'; END IF;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.rides SET status = 'PUBLISHED', updated_at = now() WHERE id = p_ride_id;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason) VALUES (p_ride_id, 'DRAFT', 'PUBLISHED', v_uid, 'Ride published');
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'PUBLISHED');
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_ride(p_ride_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.rides SET status = 'CANCELLED', cancellation_reason = trim(p_reason), updated_at = now() WHERE id = p_ride_id;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason) VALUES (p_ride_id, v_r.status, 'CANCELLED', v_uid, p_reason);
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'CANCELLED');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_rides()
RETURNS SETOF public.rides LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.rides WHERE rider_id = auth.uid() ORDER BY departure_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.search_rides(
  p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_radius_meters INTEGER DEFAULT 5000
)
RETURNS TABLE (
  ride_id UUID, ride_reference TEXT, pickup_name TEXT, destination_name TEXT,
  departure_at TIMESTAMPTZ, remaining_seats INTEGER, match_label TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.id, r.ride_reference, r.pickup_name, r.destination_name, r.departure_at,
    (r.seats_offered - r.reserved_seats) AS remaining_seats,
    CASE
      WHEN extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, 500)
       AND extensions.ST_DWithin(r.destination_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, 500)
      THEN 'Exact Match'
      ELSE 'Nearby Pickup'
    END AS match_label
  FROM public.rides r
  WHERE r.status = 'PUBLISHED' AND private.ride_access_allowed() AND r.departure_at > now()
    AND r.visibility = 'PUBLIC'
    AND (r.seats_offered - r.reserved_seats) >= 1
    AND r.departure_at > clock_timestamp()
    AND extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, p_radius_meters)
    AND extensions.ST_DWithin(r.destination_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, p_radius_meters)
  ORDER BY r.departure_at ASC
  LIMIT 25;
$$;

CREATE OR REPLACE FUNCTION public.expire_outdated_rides()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_rides INTEGER := 0; v_reqs INTEGER := 0;
BEGIN
  UPDATE public.rides SET status = 'EXPIRED', updated_at = now() WHERE status = 'PUBLISHED' AND departure_at < clock_timestamp();
  GET DIAGNOSTICS v_rides = ROW_COUNT;
  UPDATE public.ride_passenger_requests SET status = 'EXPIRED', updated_at = now() WHERE status = 'OPEN' AND expires_at < clock_timestamp();
  GET DIAGNOSTICS v_reqs = ROW_COUNT;
  RETURN jsonb_build_object('expired_rides', v_rides, 'expired_requests', v_reqs);
END;
$$;

REVOKE ALL ON FUNCTION public.create_ride(UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_ride(UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, TEXT, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.publish_ride(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.publish_ride(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.cancel_ride(UUID, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.cancel_ride(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_rides() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_my_rides() TO authenticated;
REVOKE ALL ON FUNCTION public.search_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.expire_outdated_rides() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_outdated_rides() TO service_role;


-- 8. Missing Phase 12C.2 RPCs
CREATE OR REPLACE FUNCTION public.update_ride(
  p_ride_id UUID,
  p_departure_at TIMESTAMPTZ DEFAULT NULL,
  p_seats_offered INTEGER DEFAULT NULL,
  p_waiting_time_minutes INTEGER DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_r public.rides%ROWTYPE;
  v_veh public.ride_vehicles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('DRAFT', 'PUBLISHED') THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  IF p_departure_at IS NOT NULL AND p_departure_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001';
  END IF;
  IF p_seats_offered IS NOT NULL THEN
    SELECT * INTO v_veh FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
    IF p_seats_offered < v_r.reserved_seats OR p_seats_offered > (v_veh.registered_seating_capacity - v_r.existing_occupants) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid offered seats' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.rides
  SET departure_at = COALESCE(p_departure_at, departure_at),
      seats_offered = COALESCE(p_seats_offered, seats_offered),
      waiting_time_minutes = COALESCE(p_waiting_time_minutes, waiting_time_minutes),
      notes = COALESCE(p_notes, notes),
      updated_at = now()
  WHERE id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'updated', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_details(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_r public.rides%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_r.rider_id <> v_uid AND (v_r.status <> 'PUBLISHED' OR v_r.visibility <> 'PUBLIC' OR NOT private.ride_access_allowed()) AND NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object(
    'id', v_r.id,
    'ride_reference', v_r.ride_reference,
    'pickup_name', v_r.pickup_name,
    'destination_name', v_r.destination_name,
    'departure_at', v_r.departure_at,
    'remaining_seats', (v_r.seats_offered - v_r.reserved_seats),
    'visibility', v_r.visibility,
    'status', v_r.status,
    'helmet_available', v_r.helmet_available
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_passenger_ride_request(
  p_pickup_name TEXT, p_pickup_address TEXT, p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_name TEXT, p_dest_address TEXT, p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_desired_departure_at TIMESTAMPTZ,
  p_required_seats INTEGER DEFAULT 1,
  p_flex_minutes INTEGER DEFAULT 30,
  p_visibility TEXT DEFAULT 'PUBLIC'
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
  INSERT INTO public.ride_passenger_requests (
    passenger_id, pickup_name, pickup_address, pickup_lat, pickup_lon,
    destination_name, destination_address, destination_lat, destination_lon,
    desired_departure_at, required_seats, flex_minutes, visibility, expires_at
  ) VALUES (
    v_uid, trim(p_pickup_name), trim(p_pickup_address), p_pickup_lat, p_pickup_lon,
    trim(p_dest_name), trim(p_dest_address), p_dest_lat, p_dest_lon,
    p_desired_departure_at, p_required_seats, p_flex_minutes, p_visibility, p_desired_departure_at + interval '2 hours'
  ) RETURNING id INTO v_id;
  RETURN jsonb_build_object('request_id', v_id, 'status', 'OPEN');
END;
$$;

CREATE OR REPLACE FUNCTION public.update_passenger_ride_request(p_request_id UUID, p_required_seats INTEGER DEFAULT NULL, p_notes TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_passenger_requests
  SET required_seats = COALESCE(p_required_seats, required_seats), notes = COALESCE(p_notes, notes), updated_at = now()
  WHERE id = p_request_id AND passenger_id = auth.uid() AND status = 'OPEN';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND_OR_FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('request_id', p_request_id, 'updated', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_passenger_ride_request(p_request_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_passenger_requests SET status = 'CANCELLED', updated_at = now()
  WHERE id = p_request_id AND passenger_id = auth.uid() AND status = 'OPEN';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND_OR_FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('request_id', p_request_id, 'status', 'CANCELLED');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_passenger_ride_requests()
RETURNS SETOF public.ride_passenger_requests LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_passenger_requests WHERE passenger_id = auth.uid() ORDER BY desired_departure_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.search_passenger_ride_requests(
  p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_radius_meters INTEGER DEFAULT 5000
)
RETURNS SETOF public.ride_passenger_requests LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_passenger_requests
  WHERE status = 'OPEN' AND visibility = 'PUBLIC' AND expires_at > clock_timestamp()
    AND extensions.ST_DWithin(pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, p_radius_meters)
    AND extensions.ST_DWithin(destination_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, p_radius_meters)
  ORDER BY desired_departure_at ASC LIMIT 25;
$$;

-- Route-aware matching using ST_LineLocatePoint (same-direction validation) + ST_DWithin
CREATE OR REPLACE FUNCTION public.get_matching_rides(
  p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_desired_departure_at TIMESTAMPTZ,
  p_required_seats INTEGER DEFAULT 1
)
RETURNS TABLE (
  ride_id UUID, ride_reference TEXT, pickup_name TEXT, destination_name TEXT,
  departure_at TIMESTAMPTZ, remaining_seats INTEGER, match_label TEXT, is_provisional BOOLEAN
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.id, r.ride_reference, r.pickup_name, r.destination_name, r.departure_at,
    (r.seats_offered - r.reserved_seats) AS remaining_seats,
    CASE
      WHEN extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, 500)
       AND extensions.ST_DWithin(r.destination_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, 500)
      THEN 'Exact Match'
      WHEN rg.route_line IS NOT NULL THEN 'On Your Route'
      ELSE 'Nearby Pickup'
    END AS match_label,
    COALESCE(rg.is_provisional, true) AS is_provisional
  FROM public.rides r
  LEFT JOIN public.ride_route_geometry rg ON rg.ride_id = r.id
  WHERE r.status = 'PUBLISHED' AND private.ride_access_allowed() AND r.departure_at > now()
    AND r.visibility = 'PUBLIC'
    AND (r.seats_offered - r.reserved_seats) >= p_required_seats
    AND r.departure_at BETWEEN (p_desired_departure_at - interval '2 hours') AND (p_desired_departure_at + interval '2 hours')
    AND (
      (
        rg.route_line IS NOT NULL
        AND extensions.ST_DWithin(rg.route_line, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, GREATEST(500, r.max_detour_meters))
        AND extensions.ST_DWithin(rg.route_line, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, GREATEST(500, r.max_detour_meters))
        AND extensions.ST_LineLocatePoint(rg.route_line::extensions.geometry, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326))
          < extensions.ST_LineLocatePoint(rg.route_line::extensions.geometry, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326))
      )
      OR (
        rg.route_line IS NULL
        AND extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326)::extensions.geography, 5000)
        AND extensions.ST_DWithin(r.destination_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326)::extensions.geography, 5000)
      )
    )
  ORDER BY r.departure_at ASC
  LIMIT 25;
$$;

CREATE OR REPLACE FUNCTION public.get_matching_passenger_requests(p_ride_id UUID)
RETURNS SETOF public.ride_passenger_requests LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT req.*
  FROM public.ride_passenger_requests req
  JOIN public.rides r ON r.id = p_ride_id
  WHERE r.rider_id = auth.uid()
    AND req.status = 'OPEN' AND req.visibility = 'PUBLIC' AND req.expires_at > now() AND private.ride_access_allowed()
    AND req.required_seats <= (r.seats_offered - r.reserved_seats)
    AND extensions.ST_DWithin(req.pickup_point, r.pickup_point, 5000)
    AND extensions.ST_DWithin(req.destination_point, r.destination_point, 5000)
  ORDER BY req.desired_departure_at ASC
  LIMIT 25;
$$;

REVOKE ALL ON FUNCTION public.update_ride(UUID, TIMESTAMPTZ, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.update_ride(UUID, TIMESTAMPTZ, INTEGER, INTEGER, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_ride_details(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_ride_details(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.create_passenger_ride_request(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_passenger_ride_request(TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER, INTEGER, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.update_passenger_ride_request(UUID, INTEGER, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.update_passenger_ride_request(UUID, INTEGER, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.cancel_passenger_ride_request(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.cancel_passenger_ride_request(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_passenger_ride_requests() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_my_passenger_ride_requests() TO authenticated;
REVOKE ALL ON FUNCTION public.search_passenger_ride_requests(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_passenger_ride_requests(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.get_matching_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_matching_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.get_matching_passenger_requests(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_matching_passenger_requests(UUID) TO authenticated;

-- Full passenger rows include precise locations. Keep server-only until a redacted API is available.
REVOKE EXECUTE ON FUNCTION public.get_matching_passenger_requests(UUID), public.search_passenger_ride_requests(double precision,double precision,double precision,double precision,integer) FROM PUBLIC, anon, authenticated;
