-- RideMate Phase 3, part 2: editing rides, seat offers from drivers, booking follow-up, trip sharing links and communities.
-- Nothing here opens a feature. Every switch in ride_feature_flags and every state keeps its present value.

-- 1. Columns ------------------------------------------------------------------------------------------------------
ALTER TABLE public.rides ADD COLUMN IF NOT EXISTS agreed_departure_at TIMESTAMPTZ;
COMMENT ON COLUMN public.rides.agreed_departure_at IS 'The time the first passengers agreed to. A ride with passengers may move at most 30 minutes from it.';
ALTER TABLE public.rides ADD CONSTRAINT rides_community_check CHECK (visibility <> 'COLLEGE_ONLY' OR college_id IS NOT NULL);
ALTER TABLE public.ride_bookings ADD COLUMN IF NOT EXISTS on_the_way_at TIMESTAMPTZ;
ALTER TABLE public.ride_passenger_requests ADD COLUMN IF NOT EXISTS college_id UUID REFERENCES public.ride_colleges(id),
  ADD COLUMN IF NOT EXISTS matched_booking_id UUID REFERENCES public.ride_bookings(id) ON DELETE SET NULL;
ALTER TABLE public.ride_passenger_requests DROP CONSTRAINT ride_passenger_requests_status_check,
  ADD CONSTRAINT ride_passenger_requests_status_check CHECK (status IN ('OPEN', 'MATCHED', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
  ADD CONSTRAINT ride_passenger_requests_community_check CHECK (visibility <> 'COLLEGE_ONLY' OR college_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_ride_req_open ON public.ride_passenger_requests (desired_departure_at) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_ride_req_matched ON public.ride_passenger_requests (matched_booking_id) WHERE matched_booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ride_req_passenger ON public.ride_passenger_requests (passenger_id, desired_departure_at DESC);
ALTER TABLE public.ride_request_invites ADD COLUMN IF NOT EXISTS note TEXT CHECK (length(note) <= 200),
  ADD COLUMN IF NOT EXISTS pickup_name TEXT CHECK (length(pickup_name) BETWEEN 2 AND 200), ADD COLUMN IF NOT EXISTS pickup_lat DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS pickup_lon DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS drop_name TEXT CHECK (length(drop_name) BETWEEN 2 AND 200), ADD COLUMN IF NOT EXISTS drop_lat DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS drop_lon DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS withdrawn_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.ride_bookings(id) ON DELETE SET NULL;
ALTER TABLE public.ride_safety_reports DROP CONSTRAINT ride_safety_reports_category_check,
  ADD CONSTRAINT ride_safety_reports_category_check CHECK (category IN ('sos', 'unsafe_driving', 'wrong_vehicle', 'harassment', 'no_show', 'fake_profile', 'review', 'dispute', 'other'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_ride_open_dispute ON public.ride_safety_reports (booking_id, reporter_id) WHERE category = 'dispute' AND status IN ('OPEN', 'IN_REVIEW');
CREATE INDEX IF NOT EXISTS idx_ride_reports_booking ON public.ride_safety_reports (booking_id) WHERE booking_id IS NOT NULL;

-- A community is a college, a university, a workplace or another group that YatraSetu manages. Being a verified student
-- and being a member of a community are two separate decisions.
ALTER TABLE public.ride_colleges ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'college' CHECK (kind IN ('college', 'university', 'workplace', 'other')),
  ADD COLUMN IF NOT EXISTS places JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(places) = 'array' AND jsonb_array_length(places) <= 12);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ride_community_member ON public.ride_college_verifications (user_id, college_id) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_ride_community_status ON public.ride_college_verifications (college_id, status);

CREATE TABLE IF NOT EXISTS public.ride_trip_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.ride_bookings(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash BYTEA NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  open_count INTEGER NOT NULL DEFAULT 0,
  last_opened_at TIMESTAMPTZ
);
COMMENT ON TABLE public.ride_trip_shares IS 'Links a traveller gives to family. Only a hash of the link is stored, so the database cannot reveal a working link.';
CREATE INDEX IF NOT EXISTS idx_ride_trip_shares ON public.ride_trip_shares (booking_id, owner_id);
ALTER TABLE public.ride_trip_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_trip_shares FROM PUBLIC, anon, authenticated;

-- 2. Shared rules -------------------------------------------------------------------------------------------------
-- Who may see a ride or a request: everybody, or approved members of its community while communities are switched on.
CREATE OR REPLACE FUNCTION private.in_ride_community(p_user UUID, p_community UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.college_rides_enabled AND NOT f.maintenance_mode)
    AND EXISTS (SELECT 1 FROM public.ride_college_verifications c JOIN public.ride_colleges g ON g.id = c.college_id
      WHERE c.user_id = p_user AND c.college_id = p_community AND c.status = 'approved' AND (c.expires_at IS NULL OR c.expires_at > now()) AND g.is_active);
$$;
CREATE OR REPLACE FUNCTION private.ride_open_to(p_visibility TEXT, p_community UUID, p_user UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE p_visibility WHEN 'PUBLIC' THEN true WHEN 'COLLEGE_ONLY' THEN private.in_ride_community(p_user, p_community) ELSE false END;
$$;

-- Takes the locks of several people in one fixed order, so two calls can never wait for each other.
CREATE OR REPLACE FUNCTION private.lock_ride_users(p_users UUID[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_key BIGINT;
BEGIN
  FOR v_key IN SELECT DISTINCT pg_catalog.hashtextextended('ride_user:' || u::text, 0) AS k FROM unnest(p_users) u WHERE u IS NOT NULL ORDER BY k LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(v_key);
  END LOOP;
END;
$$;

-- 3. Offering a ride: community rides, editing, copying, changing the time ------------------------------------------

DROP FUNCTION public.create_ride(uuid,text,text,double precision,double precision,text,text,double precision,double precision,timestamp with time zone,integer,integer,integer,text,boolean);

CREATE OR REPLACE FUNCTION public.create_ride(p_vehicle_id uuid, p_pickup_name text, p_pickup_address text, p_pickup_lat double precision, p_pickup_lon double precision, p_dest_name text, p_dest_address text, p_dest_lat double precision, p_dest_lon double precision, p_departure_at timestamp with time zone, p_existing_occupants integer, p_seats_offered integer, p_max_detour_meters integer DEFAULT 0, p_visibility text DEFAULT 'PUBLIC'::text, p_helmet_available boolean DEFAULT false, p_community_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_veh public.ride_vehicles%ROWTYPE;
  v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('public');
  IF NOT private.ride_access_allowed() OR p_visibility IS NULL OR p_visibility NOT IN ('PUBLIC', 'COLLEGE_ONLY') OR (p_visibility = 'PUBLIC') <> (p_community_id IS NULL)
    OR NOT private.ride_open_to(p_visibility, p_community_id, v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership and public visibility required' USING ERRCODE = 'P0001';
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
    departure_at, existing_occupants, seats_offered, max_detour_meters, visibility, college_id, helmet_available, status
  ) VALUES (
    v_uid, p_vehicle_id, trim(p_pickup_name), trim(p_pickup_address), p_pickup_lat, p_pickup_lon,
    trim(p_dest_name), trim(p_dest_address), p_dest_lat, p_dest_lon,
    p_departure_at, p_existing_occupants, p_seats_offered, p_max_detour_meters, p_visibility, p_community_id, p_helmet_available, 'DRAFT'
  ) RETURNING id INTO v_id;

  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
  VALUES (v_id, NULL, 'DRAFT', v_uid, 'Ride draft created');

  RETURN jsonb_build_object('ride_id', v_id, 'status', 'DRAFT');
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_ride(p_ride_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_type TEXT; v_state TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_uid::text, 0));
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  IF NOT private.ride_open_to(v_r.visibility, v_r.college_id, v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: You are not an approved member of this community' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;
  IF NOT private.ride_driver_ready(v_uid, v_r.vehicle_id, (v_r.departure_at AT TIME ZONE 'Asia/Kolkata')::date) THEN
    RAISE EXCEPTION 'DRIVER_NOT_READY: An approved driving licence, RC and insurance valid on the travel date are required' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_route_geometry WHERE ride_id = p_ride_id) THEN
    RAISE EXCEPTION 'ROUTE_REQUIRED: Calculate the road route before publishing' USING ERRCODE = 'P0001';
  END IF;
  SELECT vehicle_type INTO v_type FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
  FOREACH v_state IN ARRAY ARRAY[v_r.pickup_state, v_r.destination_state] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.ride_regions g WHERE g.state = v_state AND g.is_enabled AND CASE
        WHEN v_type IN ('motorcycle', 'electric_motorcycle') THEN g.motorcycle_enabled
        WHEN v_type IN ('scooter', 'electric_scooter') THEN g.scooter_enabled
        ELSE g.car_enabled END
    ) THEN
      RAISE EXCEPTION 'REGION_DISABLED: RideMate is not open for this vehicle type in this state yet' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  IF private.passenger_has_overlap(v_uid, p_ride_id) THEN
    RAISE EXCEPTION 'TIME_CONFLICT: You already have a ride at this time' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.rides SET status = 'PUBLISHED', updated_at = now() WHERE id = p_ride_id;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
  VALUES (p_ride_id, 'DRAFT', 'PUBLISHED', v_uid, 'Ride published');
  RETURN jsonb_build_object('ride_id', p_ride_id, 'ride_reference', v_r.ride_reference, 'status', 'PUBLISHED');
END;
$$;


-- What the driver needs to open a ride again in the form: to finish a draft, to change it, or to copy an old one.
CREATE OR REPLACE FUNCTION public.get_ride_for_edit(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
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
    'notes', v_r.notes, 'community_id', v_r.college_id,
    'has_passengers', EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = v_r.id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')));
END;
$$;

-- Changes the places, the vehicle or the seats of a draft. The road route has to be saved again afterwards (configure_ride).
CREATE OR REPLACE FUNCTION public.change_ride_draft(p_ride_id UUID, p_changes JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_a JSONB := p_changes->'pickup'; v_z JSONB := p_changes->'destination'; v_capacity INTEGER; v_at TIMESTAMPTZ := (p_changes->>'departure_at')::timestamptz;
  v_community UUID := nullif(p_changes->>'community_id', '')::uuid; v_people INTEGER := (p_changes->>'occupants')::integer; v_seats INTEGER := (p_changes->>'seats')::integer;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS: Only a draft can be changed here' USING ERRCODE = 'P0001'; END IF;
  IF v_at IS NULL OR v_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;
  SELECT registered_seating_capacity INTO v_capacity FROM public.ride_vehicles WHERE id = (p_changes->>'vehicle_id')::uuid AND owner_id = v_uid AND is_active AND verification_status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_VEHICLE: Approved active vehicle required' USING ERRCODE = 'P0001'; END IF;
  IF v_people IS NULL OR v_seats IS NULL OR v_people < 1 OR v_seats < 1 OR v_seats > v_capacity - v_people THEN RAISE EXCEPTION 'VALIDATION_ERROR: Offered seats exceed available vehicle capacity' USING ERRCODE = 'P0001'; END IF;
  IF v_community IS NOT NULL AND NOT private.in_ride_community(v_uid, v_community) THEN RAISE EXCEPTION 'FORBIDDEN: You are not an approved member of this community' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.rides SET vehicle_id = (p_changes->>'vehicle_id')::uuid, pickup_name = trim(v_a->>'name'), pickup_address = trim(v_a->>'address'), pickup_lat = (v_a->>'lat')::float8, pickup_lon = (v_a->>'lon')::float8,
    destination_name = trim(v_z->>'name'), destination_address = trim(v_z->>'address'), destination_lat = (v_z->>'lat')::float8, destination_lon = (v_z->>'lon')::float8,
    departure_at = v_at, existing_occupants = v_people, seats_offered = v_seats, max_detour_meters = coalesce((p_changes->>'max_detour')::integer, 0), helmet_available = coalesce((p_changes->>'helmet')::boolean, false),
    visibility = CASE WHEN v_community IS NULL THEN 'PUBLIC' ELSE 'COLLEGE_ONLY' END, college_id = v_community,
    route_distance_meters = NULL, route_duration_seconds = NULL, estimated_arrival_at = NULL, updated_at = now() WHERE id = p_ride_id;
  DELETE FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
  DELETE FROM public.ride_stops WHERE ride_id = p_ride_id;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'DRAFT');
END;
$$;

-- Takes a published ride off the search so that its route, stops or vehicle can be changed. Not possible once somebody has asked for a seat.
CREATE OR REPLACE FUNCTION public.reopen_ride(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status = 'DRAFT' THEN RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'DRAFT'); END IF;
  IF v_r.status <> 'PUBLISHED' OR v_r.departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'INVALID_STATUS: This ride can no longer be changed' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = p_ride_id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
    RAISE EXCEPTION 'INVALID_STATUS: Someone has asked for a seat, so the route and the vehicle stay as they are' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.rides SET status = 'DRAFT', updated_at = now() WHERE id = p_ride_id;
  UPDATE public.ride_request_invites SET withdrawn_at = now() WHERE ride_id = p_ride_id AND accepted_at IS NULL AND declined_at IS NULL AND withdrawn_at IS NULL;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason) VALUES (p_ride_id, 'PUBLISHED', 'DRAFT', auth.uid(), 'Opened for changes');
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'DRAFT');
END;
$$;

-- Everything of a ride that can change without choosing a new route. Passengers who already have a seat keep what they agreed to.
DROP FUNCTION public.update_ride(uuid,timestamp with time zone,integer,integer,text);
CREATE OR REPLACE FUNCTION public.update_ride(p_ride_id UUID, p_departure_at TIMESTAMPTZ DEFAULT NULL, p_seats_offered INTEGER DEFAULT NULL, p_waiting_time_minutes INTEGER DEFAULT NULL,
  p_notes TEXT DEFAULT NULL, p_options JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_capacity INTEGER; v_moved BOOLEAN := false; v_o JSONB := coalesce(p_options, '{}'::jsonb);
  v_people UUID[]; v_now UUID[]; v_agreed TIMESTAMPTZ; v_b RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  -- Lock order everywhere: people, then the ride, then its bookings.
  SELECT coalesce(array_agg(DISTINCT passenger_id), '{}') INTO v_people FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS');
  PERFORM private.lock_ride_users(v_people || v_uid);
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('DRAFT', 'PUBLISHED') THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  SELECT coalesce(array_agg(DISTINCT passenger_id), '{}') INTO v_now FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS');
  IF NOT v_now <@ v_people THEN RAISE EXCEPTION 'TRY_AGAIN: Someone has just asked for a seat. Please look at the ride again.' USING ERRCODE = 'P0001'; END IF;

  IF p_departure_at IS DISTINCT FROM v_r.departure_at AND p_departure_at IS NOT NULL THEN
    IF p_departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;
    IF v_r.status = 'PUBLISHED' THEN
      IF p_departure_at > now() + interval '60 days' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose a date within 60 days' USING ERRCODE = 'P0001'; END IF;
      -- A published time is what passengers agreed to. A small change is possible and they are told at once.
      IF v_now <> '{}' THEN
        v_agreed := coalesce(v_r.agreed_departure_at, v_r.departure_at);
        IF p_departure_at NOT BETWEEN v_agreed - interval '30 minutes' AND v_agreed + interval '30 minutes' THEN
          RAISE EXCEPTION 'INVALID_STATUS: Someone has asked for a seat. You can move the time by up to 30 minutes, or cancel this ride.' USING ERRCODE = 'P0001';
        END IF;
        IF EXISTS (SELECT 1 FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
          RAISE EXCEPTION 'INVALID_STATUS: This ride has already begun' USING ERRCODE = 'P0001';
        END IF;
      END IF;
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
  IF v_now <> '{}' AND (p_waiting_time_minutes < v_r.waiting_time_minutes OR (v_o ? 'luggage_allowance' AND v_o->>'luggage_allowance' IS DISTINCT FROM v_r.luggage_allowance)
    OR ((v_o->>'helmet_available')::boolean IS DISTINCT FROM v_r.helmet_available AND v_o ? 'helmet_available') OR ((v_o->>'ac_available')::boolean IS DISTINCT FROM v_r.ac_available AND v_o ? 'ac_available')
    OR ((v_o->>'smoking_allowed')::boolean IS DISTINCT FROM v_r.smoking_allowed AND v_o ? 'smoking_allowed') OR ((v_o->>'pets_allowed')::boolean IS DISTINCT FROM v_r.pets_allowed AND v_o ? 'pets_allowed')) THEN
    RAISE EXCEPTION 'INVALID_STATUS: Someone has asked for a seat, so the comfort choices and the waiting time you promised stay as they are' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.rides SET
    departure_at = coalesce(p_departure_at, departure_at),
    agreed_departure_at = CASE WHEN v_now = '{}' THEN NULL WHEN v_moved THEN v_agreed ELSE agreed_departure_at END,
    estimated_arrival_at = coalesce(p_departure_at, departure_at) + make_interval(secs => route_duration_seconds),
    seats_offered = coalesce(p_seats_offered, seats_offered),
    waiting_time_minutes = coalesce(p_waiting_time_minutes, waiting_time_minutes),
    notes = coalesce(left(p_notes, 500), notes),
    luggage_allowance = coalesce(v_o->>'luggage_allowance', luggage_allowance), helmet_available = coalesce((v_o->>'helmet_available')::boolean, helmet_available),
    instant_booking = coalesce((v_o->>'instant_booking')::boolean, instant_booking), ac_available = coalesce((v_o->>'ac_available')::boolean, ac_available),
    smoking_allowed = coalesce((v_o->>'smoking_allowed')::boolean, smoking_allowed), pets_allowed = coalesce((v_o->>'pets_allowed')::boolean, pets_allowed),
    max_detour_meters = coalesce((v_o->>'max_detour_meters')::integer, max_detour_meters), updated_at = now()
  WHERE id = p_ride_id;
  IF v_moved THEN
    -- Checked after the change. An error here undoes it.
    IF private.passenger_has_overlap(v_uid, p_ride_id) THEN RAISE EXCEPTION 'TIME_CONFLICT: You already have a ride at this time' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
    VALUES (p_ride_id, v_r.status, v_r.status, v_uid, 'Time changed from ' || to_char(v_r.departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI') || ' to ' || to_char(p_departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI') || ' IST');
    FOR v_b IN SELECT id, passenger_id, status, booking_reference FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('REQUESTED', 'CONFIRMED') ORDER BY id FOR UPDATE LOOP
      IF v_b.status = 'CONFIRMED' AND private.passenger_has_overlap(v_b.passenger_id, p_ride_id) THEN
        RAISE EXCEPTION 'TIME_CONFLICT: A passenger has another ride at the new time' USING ERRCODE = 'P0001';
      END IF;
      UPDATE public.ride_bookings SET expires_at = least(expires_at, p_departure_at) WHERE id = v_b.id AND status = 'REQUESTED';
      PERFORM private.ride_notify(v_b.passenger_id, 'RIDE_RESCHEDULED', 'New departure time',
        'Your driver moved ride ' || v_r.ride_reference || ' to ' || to_char(p_departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon, HH12:MI am') || ' IST. You can cancel without a problem if this does not suit you.',
        '/customer/ridemate/bookings/' || v_b.id, 'moved:' || v_b.id || ':' || extract(epoch FROM p_departure_at)::bigint);
    END LOOP;
  END IF;
  RETURN jsonb_build_object('ride_id', p_ride_id, 'updated', true, 'told', CASE WHEN v_moved THEN cardinality(v_now) ELSE 0 END);
END;
$$;

CREATE OR REPLACE FUNCTION public.repeat_ride(p_ride_id uuid, p_departures timestamp with time zone[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.cancel_ride(p_ride_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  -- A draft that nobody ever saw is simply removed.
  DELETE FROM public.rides r WHERE r.id = p_ride_id AND r.status = 'DRAFT' AND NOT EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id)
    AND NOT EXISTS (SELECT 1 FROM public.ride_status_history h WHERE h.ride_id = r.id AND h.new_status = 'PUBLISHED');
  IF FOUND THEN RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'DELETED'); END IF;
  PERFORM private.cancel_ride_and_bookings(p_ride_id, p_reason);
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'CANCELLED');
END;
$$;

CREATE OR REPLACE FUNCTION private.cancel_ride_and_bookings(p_ride_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_old TEXT; v_ref TEXT; v_b RECORD;
BEGIN
  SELECT status, ride_reference INTO v_old, v_ref FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF v_old NOT IN ('DRAFT', 'PUBLISHED', 'FULL') THEN
    RAISE EXCEPTION 'INVALID_STATUS: This ride can no longer be cancelled' USING ERRCODE = 'P0001';
  END IF;
  FOR v_b IN SELECT id, passenger_id FROM public.ride_bookings
    WHERE ride_id = p_ride_id AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') ORDER BY id
  LOOP
    PERFORM private.set_ride_booking_status(v_b.id, 'CANCELLED_BY_DRIVER', p_reason);
    PERFORM private.ride_notify(v_b.passenger_id, 'RIDE_CANCELLED', 'Ride cancelled', 'Ride ' || v_ref || ' was cancelled. Please look for another ride.', '/customer/ridemate/bookings/' || v_b.id, 'cancelled:' || v_b.id);
  END LOOP;
  UPDATE public.rides SET status = 'CANCELLED', cancellation_reason = left(trim(p_reason), 300), updated_at = now() WHERE id = p_ride_id;
  DELETE FROM public.ride_live_locations WHERE ride_id = p_ride_id;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
  VALUES (p_ride_id, v_old, 'CANCELLED', auth.uid(), left(trim(p_reason), 300));
END;
$$;


-- 4. Search -------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_matching_rides(p_pickup_lat double precision, p_pickup_lon double precision, p_dest_lat double precision, p_dest_lon double precision, p_desired_departure_at timestamp with time zone, p_required_seats integer DEFAULT 1, p_radius_meters integer DEFAULT 5000, p_window_minutes integer DEFAULT 180, p_offset integer DEFAULT 0)
RETURNS SETOF jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326) AS a,
      extensions.ST_SetSRID(extensions.ST_MakePoint(p_dest_lon, p_dest_lat), 4326) AS b,
      least(20000, greatest(500, p_radius_meters)) AS radius,
      make_interval(mins => least(720, greatest(15, p_window_minutes))) AS win
  ), near AS (
    SELECT r.*, g.is_provisional,
      extensions.ST_Distance(g.route_line, q.a::extensions.geography) AS pickup_m,
      extensions.ST_Distance(g.route_line, q.b::extensions.geography) AS drop_m,
      extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.a) AS f,
      extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.b) AS t,
      extensions.ST_DWithin(r.pickup_point, q.a::extensions.geography, 500)
        AND extensions.ST_DWithin(r.destination_point, q.b::extensions.geography, 500) AS exact
    FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id, q
    WHERE private.ride_access_allowed()
      AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
      AND r.departure_at > now() AND r.departure_at BETWEEN p_desired_departure_at - q.win AND p_desired_departure_at + q.win
      AND extensions.ST_DWithin(g.route_line, q.a::extensions.geography, q.radius)
      AND extensions.ST_DWithin(g.route_line, q.b::extensions.geography, q.radius)
  ), fit AS (
    SELECT n.*, private.ride_free_seats(n.id, n.f, n.t) AS free,
      abs(extract(epoch FROM n.departure_at - p_desired_departure_at)) / 60 AS gap_min
    FROM near n WHERE n.f < n.t AND NOT private.ride_blocked(auth.uid(), n.rider_id)
      AND private.ride_driver_ready(n.rider_id, n.vehicle_id, (n.departure_at AT TIME ZONE 'Asia/Kolkata')::date)
  )
  SELECT jsonb_build_object(
    'ride_id', x.id, 'ride_reference', x.ride_reference,
    'pickup_name', x.pickup_name, 'destination_name', x.destination_name,
    -- Rounded to roughly 1 km: exact points are shown only after confirmation.
    'pickup_lat', round(x.pickup_lat::numeric, 2), 'pickup_lon', round(x.pickup_lon::numeric, 2),
    'dest_lat', round(x.destination_lat::numeric, 2), 'dest_lon', round(x.destination_lon::numeric, 2),
    'departure_at', x.departure_at, 'remaining_seats', x.free,
    'match_label', CASE WHEN x.exact THEN 'Exact Match' WHEN x.pickup_m <= 500 AND x.drop_m <= 500 THEN 'On Your Route' ELSE 'Nearby Pickup' END,
    'pickup_walk_meters', round(x.pickup_m), 'drop_walk_meters', round(x.drop_m), 'time_gap_minutes', round(x.gap_min),
    'is_provisional', x.is_provisional, 'visibility', x.visibility, 'max_detour_meters', x.max_detour_meters, 'waiting_time_minutes', x.waiting_time_minutes,
    'vehicle_type', v.vehicle_type, 'manufacturer', v.manufacturer, 'model', v.model,
    'masked_registration', private.mask_registration(v.registration_number),
    'helmet_available', x.helmet_available, 'luggage_allowance', x.luggage_allowance,
    'instant_booking', x.instant_booking, 'ac_available', x.ac_available,
    'distance_km', round(x.route_distance_meters * (x.t - x.f)::numeric / 1000, 1),
    'duration_minutes', round(x.route_duration_seconds * (x.t - x.f) / 60),
    'driver', private.ride_public_person(x.rider_id)
  )
  FROM fit x JOIN public.ride_vehicles v ON v.id = x.vehicle_id
  WHERE x.free >= greatest(1, p_required_seats)
  ORDER BY (x.pickup_m + x.drop_m) / 1000 + x.gap_min / 15, x.departure_at, x.id
  LIMIT 20 OFFSET least(1000, greatest(0, p_offset));
$$;

DROP FUNCTION public.get_nearby_rides(double precision,double precision);

CREATE OR REPLACE FUNCTION public.get_nearby_rides(p_lat double precision, p_lon double precision, p_radius_meters integer DEFAULT 10000)
RETURNS SETOF jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH near AS (
    SELECT r.*, extensions.ST_Distance(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography) AS m
    FROM public.rides r
    WHERE private.ride_access_allowed() AND r.status = 'PUBLISHED' AND r.rider_id <> auth.uid() AND private.ride_open_to(r.visibility, r.college_id, auth.uid()) AND private.ride_open_to(r.visibility, r.college_id, r.rider_id)
      AND r.departure_at > now() AND r.departure_at < now() + interval '48 hours'
      AND extensions.ST_DWithin(r.pickup_point, extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography, least(25000, greatest(1000, p_radius_meters)))
  )
  SELECT jsonb_build_object('ride_id', n.id, 'pickup_name', n.pickup_name, 'destination_name', n.destination_name, 'departure_at', n.departure_at,
    'remaining_seats', private.ride_free_seats(n.id, 0, 1), 'pickup_walk_meters', round(n.m / 500) * 500, 'vehicle_type', v.vehicle_type, 'manufacturer', v.manufacturer, 'model', v.model,
    'driver', private.ride_public_person(n.rider_id))
  FROM near n JOIN public.ride_vehicles v ON v.id = n.vehicle_id
  WHERE NOT private.ride_blocked(auth.uid(), n.rider_id) AND private.ride_free_seats(n.id, 0, 1) > 0
    AND private.ride_driver_ready(n.rider_id, n.vehicle_id, (n.departure_at AT TIME ZONE 'Asia/Kolkata')::date)
  ORDER BY n.departure_at, n.id LIMIT 12;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_details(p_ride_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_v public.ride_vehicles%ROWTYPE; v_exact BOOLEAN; v_booking UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  v_exact := private.can_view_ride_location(p_ride_id);
  IF NOT v_exact AND NOT coalesce(private.is_ride_reviewer(), false) AND (
    v_r.status <> 'PUBLISHED' OR NOT private.ride_open_to(v_r.visibility, v_r.college_id, v_uid) OR NOT private.ride_access_allowed()
    OR private.ride_blocked(v_uid, v_r.rider_id)
  ) THEN
    RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
  SELECT id INTO v_booking FROM public.ride_bookings
  WHERE ride_id = p_ride_id AND passenger_id = v_uid AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS');
  RETURN jsonb_build_object(
    'id', v_r.id, 'ride_reference', v_r.ride_reference, 'status', v_r.status, 'visibility', v_r.visibility,
    'community', (SELECT g.name FROM public.ride_colleges g WHERE g.id = v_r.college_id), 'max_detour_meters', v_r.max_detour_meters,
    -- When the car passes each stop, from its place on the road route and the planned driving time.
    'stop_times', (SELECT coalesce(jsonb_agg(v_r.departure_at + make_interval(secs => v_r.route_duration_seconds * extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, s.stop_point::extensions.geometry)) ORDER BY s.stop_order), '[]'::jsonb)
      FROM public.ride_stops s JOIN public.ride_route_geometry g ON g.ride_id = s.ride_id WHERE s.ride_id = p_ride_id),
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


-- 5. Requests from passengers and offers from drivers ---------------------------------------------------------------
DROP FUNCTION public.create_passenger_ride_request(text,text,double precision,double precision,text,text,double precision,double precision,timestamp with time zone,integer,integer,text,text,integer,text,text);

CREATE OR REPLACE FUNCTION public.create_passenger_ride_request(p_pickup_name text, p_pickup_address text, p_pickup_lat double precision, p_pickup_lon double precision, p_dest_name text, p_dest_address text, p_dest_lat double precision, p_dest_lon double precision, p_desired_departure_at timestamp with time zone, p_required_seats integer DEFAULT 1, p_flex_minutes integer DEFAULT 30, p_visibility text DEFAULT 'PUBLIC'::text, p_vehicle text DEFAULT NULL::text, p_max_walking_meters integer DEFAULT 5000, p_luggage text DEFAULT 'none'::text, p_notes text DEFAULT NULL::text, p_community_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid UUID := auth.uid(); v_id UUID; v_x RECORD;
BEGIN
  PERFORM private.require_ridemate_enabled('public');
  IF NOT private.ride_access_allowed() OR p_visibility IS NULL OR p_visibility NOT IN ('PUBLIC', 'COLLEGE_ONLY') OR (p_visibility = 'PUBLIC') <> (p_community_id IS NULL)
    OR NOT private.ride_open_to(p_visibility, p_community_id, v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership and public visibility required' USING ERRCODE = 'P0001';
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
    desired_departure_at, required_seats, flex_minutes, visibility, college_id, expires_at,
    preferred_vehicle_category, max_walking_meters, luggage_allowance, notes
  ) VALUES (
    v_uid, trim(p_pickup_name), trim(p_pickup_address), p_pickup_lat, p_pickup_lon,
    trim(p_dest_name), trim(p_dest_address), p_dest_lat, p_dest_lon,
    p_desired_departure_at, p_required_seats, p_flex_minutes, p_visibility, p_community_id, p_desired_departure_at + interval '2 hours',
    p_vehicle, p_max_walking_meters, p_luggage, nullif(trim(p_notes), '')
  ) RETURNING id INTO v_id;
  -- Drivers whose published ride fits hear about it once, without the places.
  FOR v_x IN SELECT DISTINCT ON (r.rider_id) r.rider_id, r.ride_reference FROM public.rides r CROSS JOIN LATERAL private.requests_for_ride(r.id, r.rider_id) q
    WHERE r.status = 'PUBLISHED' AND r.rider_id <> v_uid AND q.request_id = v_id
      AND r.departure_at BETWEEN p_desired_departure_at - interval '4 hours' AND p_desired_departure_at + interval '4 hours' AND r.departure_at > now()
    ORDER BY r.rider_id, abs(extract(epoch FROM r.departure_at - p_desired_departure_at)) LIMIT 20 LOOP
    PERFORM private.ride_notify(v_x.rider_id, 'REQUEST_NEARBY', 'A passenger is going your way', 'Someone needs ' || p_required_seats || ' seat(s) along your ride ' || v_x.ride_reference || '. Open Find passengers to offer a seat.',
      '/customer/ridemate/rides?tab=offered', 'request:' || v_id);
  END LOOP;
  RETURN jsonb_build_object('request_id', v_id, 'status', 'OPEN');
END;
$$;

DROP FUNCTION private.requests_for_ride(uuid);

CREATE OR REPLACE FUNCTION private.requests_for_ride(p_ride_id uuid, p_driver uuid DEFAULT auth.uid())
RETURNS TABLE(request_id uuid, passenger_id uuid, seats integer, wanted_at timestamp with time zone, pickup_m double precision, drop_m double precision, trip_km numeric)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT q.id, q.passenger_id, q.required_seats, q.desired_departure_at, x.pickup_m, x.drop_m, round((r.route_distance_meters * (x.t - x.f))::numeric / 1000)
  FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id JOIN public.ride_vehicles v ON v.id = r.vehicle_id
  JOIN public.ride_passenger_requests q ON q.status = 'OPEN' AND q.expires_at > now() AND q.passenger_id <> r.rider_id
  CROSS JOIN LATERAL (SELECT
    extensions.ST_Distance(g.route_line, q.pickup_point) AS pickup_m, extensions.ST_Distance(g.route_line, q.destination_point) AS drop_m,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.pickup_point::extensions.geometry) AS f,
    extensions.ST_LineLocatePoint(g.route_line::extensions.geometry, q.destination_point::extensions.geometry) AS t) x
  WHERE r.id = p_ride_id AND r.rider_id = p_driver AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND extensions.ST_DWithin(g.route_line, q.pickup_point, 5000) AND extensions.ST_DWithin(g.route_line, q.destination_point, 5000)
    AND greatest(x.pickup_m, x.drop_m) <= q.max_walking_meters
    AND (q.preferred_vehicle_category IS NULL OR q.preferred_vehicle_category = private.ride_vehicle_group(v.vehicle_type))
    AND array_position(ARRAY['none', 'small', 'medium', 'large'], q.luggage_allowance) <= array_position(ARRAY['none', 'small', 'medium', 'large'], r.luggage_allowance)
    AND x.f < x.t AND q.required_seats <= private.ride_free_seats(r.id, x.f, x.t)
    AND r.departure_at BETWEEN q.desired_departure_at - make_interval(mins => greatest(60, q.flex_minutes))
      AND q.desired_departure_at + make_interval(mins => greatest(60, q.flex_minutes))
    AND private.ride_open_to(q.visibility, q.college_id, r.rider_id) AND private.ride_open_to(r.visibility, r.college_id, q.passenger_id)
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
    AND EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = q.passenger_id AND m.membership_status = 'active');
$$;

CREATE OR REPLACE FUNCTION public.get_requests_for_ride(p_ride_id uuid)
RETURNS SETOF jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  RETURN QUERY SELECT jsonb_build_object('request_id', q.request_id, 'seats', q.seats, 'wanted_at', q.wanted_at, 'trip_km', q.trip_km,
      'pickup_walk_meters', round(q.pickup_m / 500) * 500, 'drop_walk_meters', round(q.drop_m / 500) * 500,
      'luggage', p.luggage_allowance, 'notes', p.notes, 'flex_minutes', p.flex_minutes,
      'passenger', private.ride_public_person(q.passenger_id),
      'invited', i.request_id IS NOT NULL AND i.withdrawn_at IS NULL, 'declined', i.declined_at IS NOT NULL)
    FROM private.requests_for_ride(p_ride_id) q JOIN public.ride_passenger_requests p ON p.id = q.request_id
    LEFT JOIN public.ride_request_invites i ON i.request_id = q.request_id AND i.ride_id = p_ride_id
    ORDER BY i.declined_at IS NOT NULL, q.wanted_at, q.request_id LIMIT 25;
END;
$$;


-- The driver offers a seat, if they like with a better meeting point on the route and a short note.
DROP FUNCTION public.invite_ride_request(uuid,uuid);
CREATE OR REPLACE FUNCTION public.invite_ride_request(p_ride_id UUID, p_request_id UUID, p_suggest JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_passenger UUID; v_r RECORD; v_line extensions.geography; v_a JSONB := p_suggest->'pickup'; v_z JSONB := p_suggest->'drop';
  v_note TEXT := nullif(trim(p_suggest->>'note'), ''); v_pa extensions.geometry; v_pz extensions.geometry;
BEGIN
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.require_ridemate_enabled('public');
  PERFORM private.lock_ride_users(ARRAY[v_uid]);
  SELECT passenger_id INTO v_passenger FROM private.requests_for_ride(p_ride_id) q WHERE q.request_id = p_request_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This request no longer matches your ride' USING ERRCODE = 'P0001'; END IF;
  SELECT r.ride_reference, r.departure_at, r.vehicle_id INTO v_r FROM public.rides r WHERE r.id = p_ride_id;
  IF NOT private.ride_driver_ready(v_uid, v_r.vehicle_id, (v_r.departure_at AT TIME ZONE 'Asia/Kolkata')::date) THEN
    RAISE EXCEPTION 'DRIVER_NOT_READY: Your licence, RC, insurance or vehicle approval is no longer valid' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.ride_request_invites i JOIN public.rides r ON r.id = i.ride_id WHERE r.rider_id = v_uid AND i.created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can invite 20 people a day' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_note) > 200 THEN RAISE EXCEPTION 'VALIDATION_ERROR: The note is too long' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(v_a) = 'object' OR jsonb_typeof(v_z) = 'object' THEN
    -- Suggested places have to be on the route, in the right order. The passenger decides whether they suit.
    SELECT route_line INTO v_line FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
    SELECT CASE WHEN jsonb_typeof(v_a) = 'object' THEN extensions.ST_SetSRID(extensions.ST_MakePoint((v_a->>'lon')::float8, (v_a->>'lat')::float8), 4326) ELSE q.pickup_point::extensions.geometry END,
      CASE WHEN jsonb_typeof(v_z) = 'object' THEN extensions.ST_SetSRID(extensions.ST_MakePoint((v_z->>'lon')::float8, (v_z->>'lat')::float8), 4326) ELSE q.destination_point::extensions.geometry END
      INTO v_pa, v_pz FROM public.ride_passenger_requests q WHERE q.id = p_request_id;
    IF (jsonb_typeof(v_a) = 'object' AND NOT coalesce(extensions.ST_DWithin(v_line, v_pa::extensions.geography, 1000), false))
      OR (jsonb_typeof(v_z) = 'object' AND NOT coalesce(extensions.ST_DWithin(v_line, v_pz::extensions.geography, 1000), false))
      OR extensions.ST_LineLocatePoint(v_line::extensions.geometry, v_pa) >= extensions.ST_LineLocatePoint(v_line::extensions.geometry, v_pz) THEN
      RAISE EXCEPTION 'ROUTE_MISMATCH: Suggest places within 1 km of your route, with the pickup before the drop' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  INSERT INTO public.ride_request_invites AS i (request_id, ride_id, note, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon)
  VALUES (p_request_id, p_ride_id, v_note, left(trim(v_a->>'name'), 200), (v_a->>'lat')::float8, (v_a->>'lon')::float8, left(trim(v_z->>'name'), 200), (v_z->>'lat')::float8, (v_z->>'lon')::float8)
  ON CONFLICT (request_id, ride_id) DO UPDATE SET withdrawn_at = NULL, created_at = now(), note = EXCLUDED.note, pickup_name = EXCLUDED.pickup_name, pickup_lat = EXCLUDED.pickup_lat, pickup_lon = EXCLUDED.pickup_lon,
    drop_name = EXCLUDED.drop_name, drop_lat = EXCLUDED.drop_lat, drop_lon = EXCLUDED.drop_lon
    WHERE i.withdrawn_at IS NOT NULL AND i.declined_at IS NULL AND i.accepted_at IS NULL; -- an offer that was declined is never sent again
  IF FOUND THEN
    PERFORM private.ride_notify(v_passenger, 'REQUEST_INVITE', 'A driver is going your way',
      'Ride ' || v_r.ride_reference || ' leaves ' || to_char(v_r.departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon, HH12:MI am') || ' IST. Open Request a Ride to see it.',
      '/customer/ridemate/request#request-' || p_request_id, 'invite:' || p_request_id || ':' || p_ride_id);
  END IF;
  RETURN jsonb_build_object('invited', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_ride_invite(p_request_id UUID, p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_request_invites i SET withdrawn_at = now() FROM public.rides r
  WHERE i.request_id = p_request_id AND i.ride_id = p_ride_id AND r.id = i.ride_id AND r.rider_id = auth.uid() AND i.accepted_at IS NULL AND i.declined_at IS NULL AND i.withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This offer has already been answered' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('withdrawn', true);
END;
$$;

-- The offers a driver made, and what became of them.
CREATE OR REPLACE FUNCTION public.get_my_sent_ride_invites()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('request_id', i.request_id, 'ride_id', r.id, 'ride_reference', r.ride_reference, 'departure_at', r.departure_at, 'pickup_name', r.pickup_name, 'destination_name', r.destination_name,
    'passenger', private.ride_public_person(q.passenger_id), 'seats', q.required_seats, 'sent_at', i.created_at, 'suggested_pickup', i.pickup_name, 'suggested_drop', i.drop_name, 'note', i.note, 'booking_id', i.booking_id,
    'state', CASE WHEN i.accepted_at IS NOT NULL THEN 'ACCEPTED' WHEN i.declined_at IS NOT NULL THEN 'DECLINED' WHEN i.withdrawn_at IS NOT NULL THEN 'WITHDRAWN'
      WHEN q.status <> 'OPEN' OR q.expires_at <= now() OR r.status <> 'PUBLISHED' OR r.departure_at <= now() THEN 'CLOSED' ELSE 'PENDING' END)
  FROM public.ride_request_invites i JOIN public.rides r ON r.id = i.ride_id JOIN public.ride_passenger_requests q ON q.id = i.request_id
  WHERE r.rider_id = auth.uid() AND r.departure_at > now() - interval '7 days' ORDER BY i.created_at DESC, i.request_id LIMIT 50;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_invites()
RETURNS SETOF jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object('request_id', i.request_id, 'ride_id', r.id, 'ride_reference', r.ride_reference, 'departure_at', r.departure_at,
    'pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'invited_at', i.created_at,
    'vehicle_type', v.vehicle_type, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model,
    'remaining_seats', private.ride_free_seats(r.id, 0, 1), 'instant_booking', r.instant_booking, 'note', i.note, 'suggested_pickup', i.pickup_name, 'suggested_drop', i.drop_name,
    -- How far the passenger has to walk, from the place the driver suggests or from the route itself.
    'pickup_walk_meters', round(CASE WHEN i.pickup_lat IS NULL THEN extensions.ST_Distance(g.route_line, q.pickup_point) ELSE extensions.ST_Distance(extensions.ST_SetSRID(extensions.ST_MakePoint(i.pickup_lon, i.pickup_lat), 4326)::extensions.geography, q.pickup_point) END),
    'drop_walk_meters', round(CASE WHEN i.drop_lat IS NULL THEN extensions.ST_Distance(g.route_line, q.destination_point) ELSE extensions.ST_Distance(extensions.ST_SetSRID(extensions.ST_MakePoint(i.drop_lon, i.drop_lat), 4326)::extensions.geography, q.destination_point) END),
    'driver', private.ride_public_person(r.rider_id))
  FROM public.ride_request_invites i JOIN public.ride_passenger_requests q ON q.id = i.request_id JOIN public.rides r ON r.id = i.ride_id
  JOIN public.ride_vehicles v ON v.id = r.vehicle_id LEFT JOIN public.ride_route_geometry g ON g.ride_id = r.id
  WHERE q.passenger_id = auth.uid() AND q.status = 'OPEN' AND q.expires_at > now() AND i.declined_at IS NULL AND i.withdrawn_at IS NULL AND r.status = 'PUBLISHED' AND r.departure_at > now()
    AND NOT private.ride_blocked(q.passenger_id, r.rider_id)
  ORDER BY r.departure_at LIMIT 20;
$$;

CREATE OR REPLACE FUNCTION public.decline_ride_invite(p_request_id uuid, p_ride_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_r RECORD;
BEGIN
  UPDATE public.ride_request_invites i SET declined_at = now()
  FROM public.ride_passenger_requests q, public.rides r
  WHERE i.request_id = p_request_id AND i.ride_id = p_ride_id AND i.declined_at IS NULL AND i.withdrawn_at IS NULL AND i.accepted_at IS NULL
    AND q.id = i.request_id AND q.passenger_id = auth.uid() AND r.id = i.ride_id
  RETURNING r.rider_id, r.ride_reference INTO v_r;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This invitation is no longer open' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_notify(v_r.rider_id, 'INVITE_DECLINED', 'Invitation declined', 'A passenger you invited to ride ' || v_r.ride_reference || ' will not join this time.',
    '/customer/ridemate/rides?tab=offered', 'declined:' || p_request_id || ':' || p_ride_id);
  RETURN jsonb_build_object('declined', true);
END;
$$;


-- Passengers near a driver who has not published a ride yet. No place names: only distance, direction and time.
CREATE OR REPLACE FUNCTION public.get_nearby_ride_requests(p_lat DOUBLE PRECISION, p_lon DOUBLE PRECISION, p_radius_meters INTEGER DEFAULT 10000)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH me AS (SELECT extensions.ST_SetSRID(extensions.ST_MakePoint(p_lon, p_lat), 4326)::extensions.geography AS p,
      private.ride_access_allowed() AND coalesce((public.get_ride_eligibility()->>'driver_eligible')::boolean, false) AS allowed)
  SELECT jsonb_build_object('request_id', q.id, 'seats', q.required_seats, 'wanted_at', q.desired_departure_at, 'flex_minutes', q.flex_minutes, 'vehicle', q.preferred_vehicle_category, 'luggage', q.luggage_allowance,
    'distance_km', greatest(1, round(extensions.ST_Distance(q.pickup_point, me.p) / 1000)), 'trip_km', greatest(1, round(extensions.ST_Distance(q.pickup_point, q.destination_point) / 1000)),
    'heading', (ARRAY['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'])[1 + (round(degrees(extensions.ST_Azimuth(q.pickup_point, q.destination_point)) / 45)::integer % 8)])
  FROM public.ride_passenger_requests q, me
  WHERE me.allowed AND q.status = 'OPEN' AND q.expires_at > now() AND q.passenger_id <> auth.uid() AND q.desired_departure_at < now() + interval '7 days'
    AND extensions.ST_DWithin(q.pickup_point, me.p, least(25000, greatest(1000, p_radius_meters)))
    AND private.ride_open_to(q.visibility, q.college_id, auth.uid()) AND NOT private.ride_blocked(auth.uid(), q.passenger_id)
  ORDER BY q.desired_departure_at, q.id LIMIT 12;
$$;

-- 6. Bookings -------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.book_ride_seat(p_ride_id uuid, p_seats integer, p_pickup_name text, p_pickup_lat double precision, p_pickup_lon double precision, p_drop_name text, p_drop_lat double precision, p_drop_lon double precision, p_note text, p_idempotency_key uuid, p_offered boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_b public.ride_bookings%ROWTYPE; v_type TEXT;
  v_line extensions.geography; v_a extensions.geometry; v_z extensions.geometry;
  v_f DOUBLE PRECISION; v_t DOUBLE PRECISION; v_off DOUBLE PRECISION; v_instant BOOLEAN;
BEGIN
  PERFORM private.require_ride_flag('bookings_enabled');
  IF v_uid IS NULL OR NOT private.ride_access_allowed() THEN
    RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001';
  END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Request key required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.lock_ride_users(ARRAY[v_uid]);

  SELECT * INTO v_b FROM public.ride_bookings WHERE passenger_id = v_uid AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('booking_id', v_b.id, 'booking_reference', v_b.booking_reference, 'status', v_b.status);
  END IF;
  IF (SELECT count(*) FROM public.ride_bookings WHERE passenger_id = v_uid AND created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many requests. Please try again later' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.status <> 'PUBLISHED' OR NOT private.ride_open_to(v_r.visibility, v_r.college_id, v_uid) OR v_r.departure_at <= clock_timestamp()
    OR private.ride_blocked(v_uid, v_r.rider_id)
    OR (v_r.rider_id <> v_uid AND NOT private.ride_driver_ready(v_r.rider_id, v_r.vehicle_id, (v_r.departure_at AT TIME ZONE 'Asia/Kolkata')::date)) THEN
    RAISE EXCEPTION 'RIDE_UNAVAILABLE: This ride is no longer available' USING ERRCODE = 'P0001';
  END IF;
  IF v_r.rider_id = v_uid THEN RAISE EXCEPTION 'VALIDATION_ERROR: You cannot book your own ride' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.ride_bookings WHERE ride_id = p_ride_id AND passenger_id = v_uid
    AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
    RAISE EXCEPTION 'ALREADY_BOOKED: You already have a request for this ride' USING ERRCODE = 'P0001';
  END IF;
  SELECT vehicle_type INTO v_type FROM public.ride_vehicles WHERE id = v_r.vehicle_id;
  IF p_seats IS NULL OR p_seats < 1 OR p_seats > (CASE WHEN private.is_two_wheeler(v_type) THEN 1 ELSE 6 END) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Invalid number of seats' USING ERRCODE = 'P0001';
  END IF;

  SELECT route_line INTO v_line FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
  v_a := extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lon, p_pickup_lat), 4326);
  v_z := extensions.ST_SetSRID(extensions.ST_MakePoint(p_drop_lon, p_drop_lat), 4326);
  v_off := greatest(extensions.ST_Distance(v_line, v_a::extensions.geography), extensions.ST_Distance(v_line, v_z::extensions.geography));
  v_f := extensions.ST_LineLocatePoint(v_line::extensions.geometry, v_a);
  v_t := extensions.ST_LineLocatePoint(v_line::extensions.geometry, v_z);
  IF v_off IS NULL OR v_off > 20000 OR v_f >= v_t THEN
    RAISE EXCEPTION 'ROUTE_MISMATCH: These points are not on this ride''s route and direction' USING ERRCODE = 'P0001';
  END IF;
  IF private.ride_free_seats(p_ride_id, v_f, v_t) < p_seats THEN
    RAISE EXCEPTION 'SEATS_UNAVAILABLE: Not enough seats are left on this part of the route' USING ERRCODE = 'P0001';
  END IF;
  IF private.passenger_has_overlap(v_uid, p_ride_id) THEN
    RAISE EXCEPTION 'TIME_CONFLICT: You already have a ride at this time' USING ERRCODE = 'P0001';
  END IF;

  -- Confirmed at once when the driver has offered this seat, or allows it and would not need a longer detour than they accept.
  v_instant := p_offered OR (v_r.instant_booking AND v_off <= greatest(500, v_r.max_detour_meters));
  INSERT INTO public.ride_bookings (ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon,
    from_fraction, to_fraction, note, idempotency_key, expires_at)
  VALUES (p_ride_id, v_uid, p_seats, trim(p_pickup_name), p_pickup_lat, p_pickup_lon, trim(p_drop_name), p_drop_lat, p_drop_lon,
    v_f, v_t, nullif(trim(p_note), ''), p_idempotency_key, least(v_r.departure_at, now() + interval '24 hours'))
  RETURNING * INTO v_b;
  INSERT INTO public.ride_booking_events (booking_id, new_status, actor_id) VALUES (v_b.id, 'REQUESTED', v_uid);
  IF v_instant THEN
    PERFORM private.set_ride_booking_status(v_b.id, 'CONFIRMED', NULL);
    PERFORM private.ride_notify(v_uid, 'BOOKING_CONFIRMED', 'Seat confirmed', 'Your seat on ' || v_r.ride_reference || ' is confirmed.', '/customer/ridemate/bookings/' || v_b.id, 'confirmed:' || v_b.id);
  END IF;
  PERFORM private.ride_notify(v_r.rider_id, CASE WHEN p_offered THEN 'INVITE_ACCEPTED' WHEN v_instant THEN 'BOOKING_CONFIRMED' ELSE 'RIDE_REQUEST' END,
    CASE WHEN p_offered THEN 'Your offer was accepted' WHEN v_instant THEN 'New passenger confirmed' ELSE 'New ride request' END,
    p_seats || ' seat(s) on ' || v_r.ride_reference || '.', '/customer/ridemate/bookings/' || v_b.id, 'asked:' || v_b.id);
  RETURN jsonb_build_object('booking_id', v_b.id, 'booking_reference', v_b.booking_reference,
    'status', CASE WHEN v_instant THEN 'CONFIRMED' ELSE 'REQUESTED' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.request_ride_booking(p_ride_id UUID, p_seats INTEGER, p_pickup_name TEXT, p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_drop_name TEXT, p_drop_lat DOUBLE PRECISION, p_drop_lon DOUBLE PRECISION, p_note TEXT, p_idempotency_key UUID)
RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.book_ride_seat(p_ride_id, p_seats, p_pickup_name, p_pickup_lat, p_pickup_lon, p_drop_name, p_drop_lat, p_drop_lon, p_note, p_idempotency_key, false);
$$;

-- The passenger takes an offered seat. The driver has already agreed, so the seat is confirmed if it is still free.
CREATE OR REPLACE FUNCTION public.accept_ride_invite(p_request_id UUID, p_ride_id UUID, p_idempotency_key UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_q public.ride_passenger_requests%ROWTYPE; v_i public.ride_request_invites%ROWTYPE; v_b public.ride_bookings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.lock_ride_users(ARRAY[v_uid]);
  SELECT * INTO v_q FROM public.ride_passenger_requests WHERE id = p_request_id AND passenger_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Request not found' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_i FROM public.ride_request_invites WHERE request_id = p_request_id AND ride_id = p_ride_id;
  IF v_i.accepted_at IS NOT NULL THEN -- a second tap gets the same booking
    SELECT * INTO v_b FROM public.ride_bookings WHERE id = v_i.booking_id;
    RETURN jsonb_build_object('booking_id', v_b.id, 'booking_reference', v_b.booking_reference, 'status', v_b.status);
  END IF;
  IF v_i.request_id IS NULL OR v_i.declined_at IS NOT NULL OR v_i.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_FOUND: The driver has taken this offer back' USING ERRCODE = 'P0001'; END IF;
  IF v_q.status <> 'OPEN' OR v_q.expires_at <= clock_timestamp() THEN RAISE EXCEPTION 'INVALID_STATUS: This request is no longer open' USING ERRCODE = 'P0001'; END IF;
  RETURN private.book_ride_seat(p_ride_id, v_q.required_seats,
    CASE WHEN v_i.pickup_lat IS NULL THEN left(v_q.pickup_name, 200) ELSE v_i.pickup_name END, coalesce(v_i.pickup_lat, v_q.pickup_lat), coalesce(v_i.pickup_lon, v_q.pickup_lon),
    CASE WHEN v_i.drop_lat IS NULL THEN left(v_q.destination_name, 200) ELSE v_i.drop_name END, coalesce(v_i.drop_lat, v_q.destination_lat), coalesce(v_i.drop_lon, v_q.destination_lon), v_q.notes, p_idempotency_key, true);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_ride_booking(p_booking_id uuid, p_accept boolean, p_reason text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_new TEXT; v_passenger UUID;
BEGIN
  PERFORM private.require_ride_flag('bookings_enabled');
  IF NOT private.is_ride_booking_party(p_booking_id) THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  -- Same lock order as request_ride_booking: passenger, then ride, then booking.
  SELECT passenger_id INTO v_passenger FROM public.ride_bookings WHERE id = p_booking_id;
  PERFORM private.lock_ride_users(ARRAY[v_passenger]);
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_r.rider_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_b.status <> 'REQUESTED' OR v_b.expires_at <= clock_timestamp() OR v_r.status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'INVALID_STATUS: This request is no longer open' USING ERRCODE = 'P0001';
  END IF;
  IF p_accept THEN
    IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
    IF NOT private.ride_driver_ready(v_r.rider_id, v_r.vehicle_id, (v_r.departure_at AT TIME ZONE 'Asia/Kolkata')::date) THEN
      RAISE EXCEPTION 'DRIVER_NOT_READY: Your licence, RC, insurance or vehicle approval is no longer valid' USING ERRCODE = 'P0001';
    END IF;
    IF private.ride_free_seats(v_r.id, v_b.from_fraction, v_b.to_fraction) < v_b.seats THEN
      RAISE EXCEPTION 'SEATS_UNAVAILABLE: Not enough seats are left on this part of the route' USING ERRCODE = 'P0001';
    END IF;
    IF private.passenger_has_overlap(v_b.passenger_id, v_r.id) THEN
      RAISE EXCEPTION 'TIME_CONFLICT: The passenger has another ride at this time' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  v_new := CASE WHEN p_accept THEN 'CONFIRMED' ELSE 'REJECTED' END;
  PERFORM private.set_ride_booking_status(p_booking_id, v_new, p_reason);
  PERFORM private.ride_notify(v_b.passenger_id, 'BOOKING_' || v_new,
    CASE WHEN p_accept THEN 'Seat confirmed' ELSE 'Request declined' END,
    'Your request ' || v_b.booking_reference || CASE WHEN p_accept THEN ' was accepted.' ELSE ' was declined.' END, '/customer/ridemate/bookings/' || p_booking_id, 'answer:' || p_booking_id);
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', v_new);
END;
$$;

CREATE OR REPLACE FUNCTION private.set_ride_booking_status(p_booking_id uuid, p_status text, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_old TEXT; v_ride UUID; v_passenger UUID; v_request UUID;
BEGIN
  SELECT status, ride_id, passenger_id INTO v_old, v_ride, v_passenger FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
  UPDATE public.ride_bookings SET
    status = p_status,
    status_reason = coalesce(left(trim(p_reason), 300), status_reason),
    arrived_at = CASE WHEN p_status = 'DRIVER_ARRIVED' THEN clock_timestamp() ELSE arrived_at END,
    started_at = CASE WHEN p_status = 'IN_PROGRESS' THEN clock_timestamp() ELSE started_at END,
    completed_at = CASE WHEN p_status = 'COMPLETED' THEN clock_timestamp() ELSE completed_at END,
    updated_at = clock_timestamp()
  WHERE id = p_booking_id;
  INSERT INTO public.ride_booking_events (booking_id, old_status, new_status, actor_id, reason)
  VALUES (p_booking_id, v_old, p_status, auth.uid(), left(trim(p_reason), 300));
  IF p_status NOT IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') THEN
    DELETE FROM public.ride_start_codes WHERE booking_id = p_booking_id;
  END IF;
  UPDATE public.rides SET reserved_seats = seats_offered - private.ride_free_seats(v_ride, 0, 1), updated_at = now()
  WHERE id = v_ride;

  -- The passenger's request follows the booking that came from it.
  IF p_status = 'CONFIRMED' THEN
    UPDATE public.ride_request_invites i SET accepted_at = now(), booking_id = p_booking_id FROM public.ride_passenger_requests q
    WHERE q.id = i.request_id AND i.ride_id = v_ride AND q.passenger_id = v_passenger AND q.status = 'OPEN' AND i.declined_at IS NULL AND i.withdrawn_at IS NULL RETURNING q.id INTO v_request;
    UPDATE public.ride_passenger_requests SET status = 'MATCHED', matched_booking_id = p_booking_id, updated_at = now() WHERE id = v_request;
  ELSIF p_status IN ('COMPLETED', 'NO_SHOW', 'EXPIRED', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_DRIVER') THEN
    -- If the driver backs out, the request is open again for other drivers.
    UPDATE public.ride_passenger_requests SET updated_at = now(), status = CASE WHEN p_status = 'COMPLETED' THEN 'COMPLETED' WHEN p_status = 'CANCELLED_BY_PASSENGER' THEN 'CANCELLED'
        WHEN p_status = 'CANCELLED_BY_DRIVER' AND expires_at > now() THEN 'OPEN' ELSE 'EXPIRED' END
      WHERE matched_booking_id = p_booking_id;
  END IF;
  IF p_status NOT IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') THEN
    -- People who follow the trip still see for an hour that it is over.
    UPDATE public.ride_trip_shares SET expires_at = least(expires_at, now() + interval '1 hour') WHERE booking_id = p_booking_id;
    -- The ride is over when the last passenger has left, whoever that is and however it ends.
    IF NOT EXISTS (SELECT 1 FROM public.ride_bookings WHERE ride_id = v_ride AND status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
      UPDATE public.rides SET status = 'COMPLETED', updated_at = now() WHERE id = v_ride AND status = 'IN_PROGRESS';
      IF FOUND THEN
        INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason) VALUES (v_ride, 'IN_PROGRESS', 'COMPLETED', auth.uid(), 'No passengers left');
        DELETE FROM public.ride_live_locations WHERE ride_id = v_ride;
      END IF;
    END IF;
  END IF;
END;
$$;


-- "On the way" is a step that both sides see, not a new state: the seat stays confirmed until the driver has arrived.

CREATE OR REPLACE FUNCTION public.advance_ride_booking(p_booking_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_r.rider_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF p_status = 'DRIVER_ARRIVING' THEN
    IF v_b.status <> 'CONFIRMED' OR v_b.on_the_way_at IS NOT NULL OR clock_timestamp() < v_r.departure_at - interval '3 hours' THEN
      RAISE EXCEPTION 'INVALID_STATUS: This step is not available yet' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.ride_bookings SET on_the_way_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = p_booking_id;
    INSERT INTO public.ride_booking_events (booking_id, old_status, new_status, actor_id) VALUES (p_booking_id, v_b.status, 'DRIVER_ARRIVING', auth.uid());
    PERFORM private.ride_notify(v_b.passenger_id, 'BOOKING_DRIVER_ARRIVING', 'Your driver is on the way', 'Please be ready at your pickup point.', '/customer/ridemate/bookings/' || p_booking_id, 'DRIVER_ARRIVING:' || p_booking_id);
    RETURN jsonb_build_object('booking_id', p_booking_id, 'status', v_b.status);
  END IF;
  IF NOT (
    (p_status = 'DRIVER_ARRIVED' AND v_b.status = 'CONFIRMED' AND clock_timestamp() >= v_r.departure_at - interval '1 hour')
    OR (p_status = 'NO_SHOW' AND v_b.status = 'DRIVER_ARRIVED'
      AND clock_timestamp() >= greatest(v_b.arrived_at, v_r.departure_at) + make_interval(mins => v_r.waiting_time_minutes))
    OR (p_status = 'COMPLETED' AND v_b.status = 'IN_PROGRESS')
  ) THEN
    RAISE EXCEPTION 'INVALID_STATUS: This step is not available yet' USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.set_ride_booking_status(p_booking_id, p_status, NULL);
  PERFORM private.ride_notify(v_b.passenger_id, 'BOOKING_' || p_status,
    CASE p_status WHEN 'DRIVER_ARRIVED' THEN 'Your driver has arrived' WHEN 'NO_SHOW' THEN 'Marked as no-show' ELSE 'Ride completed' END,
    CASE p_status WHEN 'DRIVER_ARRIVED' THEN 'Check the vehicle before you share your start code.'
      WHEN 'NO_SHOW' THEN 'Report a problem if this is not correct.' ELSE 'You can now rate your ride.' END, '/customer/ridemate/bookings/' || p_booking_id, p_status || ':' || p_booking_id);
  IF p_status = 'COMPLETED' THEN
    PERFORM private.ride_notify(v_r.rider_id, 'BOOKING_RATE', 'How was your passenger?', 'Booking ' || v_b.booking_reference || ' is complete. You can rate it for 14 days.', '/customer/ridemate/bookings/' || p_booking_id, 'rate:' || p_booking_id);
  END IF;
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_ride_booking(p_booking_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_driver UUID; v_new TEXT;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  IF v_b.status NOT IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') THEN
    RAISE EXCEPTION 'INVALID_STATUS: This booking can no longer be cancelled' USING ERRCODE = 'P0001';
  END IF;
  SELECT rider_id INTO v_driver FROM public.rides WHERE id = v_b.ride_id;
  v_new := CASE WHEN v_driver = auth.uid() THEN 'CANCELLED_BY_DRIVER' ELSE 'CANCELLED_BY_PASSENGER' END;
  PERFORM private.set_ride_booking_status(p_booking_id, v_new, p_reason);
  PERFORM private.ride_notify(CASE WHEN v_driver = auth.uid() THEN v_b.passenger_id ELSE v_driver END,
    'BOOKING_CANCELLED', 'Booking cancelled', 'Booking ' || v_b.booking_reference || ' was cancelled.', '/customer/ridemate/bookings/' || p_booking_id, 'cancelled:' || p_booking_id);
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', v_new);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_ride_start_code(p_booking_id uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_c public.ride_start_codes%ROWTYPE;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_r.rider_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_b.status <> 'DRIVER_ARRIVED' THEN RAISE EXCEPTION 'INVALID_STATUS: Mark yourself as arrived first' USING ERRCODE = 'P0001'; END IF;
  -- Papers can run out between booking and departure, so they are checked once more before anybody gets in.
  IF NOT private.ride_driver_ready(v_r.rider_id, v_r.vehicle_id, private.ist_today()) THEN
    RAISE EXCEPTION 'DRIVER_NOT_READY: Your licence, RC, insurance or vehicle approval is not valid today. You cannot start this ride.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_c FROM public.ride_start_codes WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_c.expires_at <= clock_timestamp() OR v_c.attempts >= 5 THEN
    RETURN jsonb_build_object('verified', false, 'message', 'Ask the passenger for a new code.');
  END IF;
  IF v_c.code_hash <> sha256(convert_to(v_c.salt::text || trim(coalesce(p_code, '')), 'UTF8')) THEN
    UPDATE public.ride_start_codes SET attempts = attempts + 1 WHERE booking_id = p_booking_id;
    RETURN jsonb_build_object('verified', false, 'message', 'Incorrect code. ' || (4 - v_c.attempts) || ' attempts left.');
  END IF;
  PERFORM private.set_ride_booking_status(p_booking_id, 'IN_PROGRESS', NULL);
  IF v_r.status = 'PUBLISHED' THEN
    UPDATE public.rides SET status = 'IN_PROGRESS', updated_at = now() WHERE id = v_r.id;
    INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
    VALUES (v_r.id, 'PUBLISHED', 'IN_PROGRESS', auth.uid(), 'First passenger verified');
  END IF;
  PERFORM private.ride_notify(v_b.passenger_id, 'RIDE_STARTED', 'Ride started', 'Have a safe journey. You can share your trip with someone you trust.', '/customer/ridemate/bookings/' || p_booking_id, 'started:' || p_booking_id);
  RETURN jsonb_build_object('verified', true, 'status', 'IN_PROGRESS');
END;
$$;

CREATE OR REPLACE FUNCTION private.close_rides_of_inactive_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_x RECORD;
BEGIN
  FOR v_x IN SELECT id FROM public.rides WHERE rider_id = NEW.user_id AND status IN ('DRAFT', 'PUBLISHED', 'FULL') ORDER BY id LOOP
    PERFORM private.cancel_ride_and_bookings(v_x.id, 'Driver membership is no longer active');
  END LOOP;
  FOR v_x IN SELECT b.id, b.booking_reference, r.rider_id FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
    WHERE b.passenger_id = NEW.user_id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') ORDER BY r.id FOR UPDATE OF r LOOP
    PERFORM private.set_ride_booking_status(v_x.id, 'CANCELLED_BY_PASSENGER', 'Passenger membership is no longer active');
    PERFORM private.ride_notify(v_x.rider_id, 'BOOKING_CANCELLED', 'Booking cancelled', 'Booking ' || v_x.booking_reference || ' was cancelled.', '/customer/ridemate/bookings/' || v_x.id, 'cancelled:' || v_x.id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_bookings(p_as text DEFAULT 'passenger'::text, p_booking_id uuid DEFAULT NULL::uuid, p_offset integer DEFAULT 0)
RETURNS SETOF jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', b.id, 'booking_reference', b.booking_reference, 'ride_id', r.id, 'ride_reference', r.ride_reference,
    'role', CASE WHEN r.rider_id = auth.uid() THEN 'driver' ELSE 'passenger' END,
    'status', CASE WHEN b.status = 'REQUESTED' AND b.expires_at <= now() THEN 'EXPIRED' ELSE b.status END,
    'status_reason', b.status_reason, 'note', b.note, 'seats', b.seats,
    'pickup_name', b.pickup_name, 'drop_name', b.drop_name,
    'pickup_lat', CASE WHEN x.exact THEN b.pickup_lat END, 'pickup_lon', CASE WHEN x.exact THEN b.pickup_lon END,
    'drop_lat', CASE WHEN x.exact THEN b.drop_lat END, 'drop_lon', CASE WHEN x.exact THEN b.drop_lon END,
    'departure_at', r.departure_at, 'estimated_arrival_at', r.estimated_arrival_at,
    'waiting_time_minutes', r.waiting_time_minutes, 'on_the_way_at', b.on_the_way_at, 'arrived_at', b.arrived_at, 'completed_at', b.completed_at, 'agreed_departure_at', r.agreed_departure_at,
    'dispute', (SELECT jsonb_build_object('status', s.status, 'mine', s.reporter_id = auth.uid(), 'report_reference', CASE WHEN s.reporter_id = auth.uid() THEN s.report_reference END)
      FROM public.ride_safety_reports s WHERE s.booking_id = b.id AND s.category = 'dispute' ORDER BY s.created_at DESC LIMIT 1), 'created_at', b.created_at,
    'vehicle_type', v.vehicle_type, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model,
    -- The passenger needs the full number to recognise the right vehicle, but only once confirmed.
    'registration', CASE WHEN x.exact THEN v.registration_number ELSE private.mask_registration(v.registration_number) END,
    'other', private.ride_public_person(CASE WHEN r.rider_id = auth.uid() THEN b.passenger_id ELSE r.rider_id END),
    'unread', (SELECT count(*) FROM public.ride_messages m WHERE m.booking_id = b.id AND m.sender_id <> auth.uid() AND m.read_at IS NULL),
    'reviewed', EXISTS (SELECT 1 FROM public.ride_reviews rv WHERE rv.booking_id = b.id AND rv.reviewer_id = auth.uid())
  )
  FROM public.ride_bookings b
  JOIN public.rides r ON r.id = b.ride_id
  JOIN public.ride_vehicles v ON v.id = r.vehicle_id
  CROSS JOIN LATERAL (SELECT b.passenger_id = auth.uid() AND b.status = 'REQUESTED' OR b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') AS live) l
  CROSS JOIN LATERAL (SELECT b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') AS exact) x
  WHERE auth.uid() IS NOT NULL
    AND CASE WHEN p_booking_id IS NOT NULL THEN b.id = p_booking_id AND auth.uid() IN (b.passenger_id, r.rider_id)
      WHEN p_as = 'driver' THEN r.rider_id = auth.uid() ELSE b.passenger_id = auth.uid() END
  ORDER BY l.live DESC, r.departure_at DESC, b.id
  LIMIT 30 OFFSET greatest(0, p_offset);
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_reviews(p_offset integer DEFAULT 0)
RETURNS SETOF jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object('id', v.id, 'booking_id', v.booking_id, 'rating', v.rating, 'comment', v.comment, 'created_at', v.created_at,
    'as', CASE WHEN r.rider_id = auth.uid() THEN 'driver' ELSE 'passenger' END, 'pickup_name', b.pickup_name, 'drop_name', b.drop_name)
  FROM public.ride_reviews v JOIN public.ride_bookings b ON b.id = v.booking_id JOIN public.rides r ON r.id = b.ride_id
  WHERE v.reviewee_id = auth.uid() AND NOT v.is_hidden
    AND (v.created_at < now() - interval '7 days' OR EXISTS (SELECT 1 FROM public.ride_reviews o WHERE o.booking_id = v.booking_id AND o.reviewer_id = auth.uid()))
  ORDER BY v.created_at DESC, v.id LIMIT 30 OFFSET greatest(0, p_offset);
$$;

CREATE OR REPLACE FUNCTION public.send_ride_message(p_booking_id uuid, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid UUID := auth.uid(); v_status TEXT; v_other UUID; v_id UUID; v_body TEXT := trim(coalesce(p_body, ''));
BEGIN
  PERFORM private.require_ride_flag('chat_enabled');
  IF NOT private.is_ride_booking_party(p_booking_id) THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  SELECT b.status, CASE WHEN b.passenger_id = v_uid THEN r.rider_id ELSE b.passenger_id END INTO v_status, v_other
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = p_booking_id;
  IF v_status NOT IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') OR private.ride_blocked(v_uid, v_other) THEN
    RAISE EXCEPTION 'CHAT_CLOSED: This conversation is closed' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_body) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write 1 to 500 characters' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_chat:' || v_uid::text, 0));
  IF (SELECT count(*) FROM public.ride_messages WHERE sender_id = v_uid AND created_at > now() - interval '1 minute') >= 15 THEN
    RAISE EXCEPTION 'RATE_LIMITED: You are sending messages too quickly' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES (p_booking_id, v_uid, v_body) RETURNING id INTO v_id;
  -- One notice for each conversation until it is read, without the text of the message.
  IF NOT EXISTS (SELECT 1 FROM public.ride_notifications n WHERE n.user_id = v_other AND n.event_type = 'NEW_MESSAGE' AND NOT n.is_read AND n.link = '/customer/ridemate/messages?with=' || p_booking_id) THEN
    PERFORM private.ride_notify(v_other, 'NEW_MESSAGE', 'New message', coalesce(private.ride_public_person(v_uid)->>'name', 'A member') || ' wrote to you about your ride.', '/customer/ridemate/messages?with=' || p_booking_id, 'message:' || v_id);
  END IF;
  RETURN jsonb_build_object('message_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_ride_messages_read(p_booking_id UUID)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.ride_messages SET read_at = now()
  WHERE booking_id = p_booking_id AND sender_id <> auth.uid() AND read_at IS NULL AND private.is_ride_booking_party(p_booking_id);
  UPDATE public.ride_notifications SET is_read = true WHERE user_id = auth.uid() AND event_type = 'NEW_MESSAGE' AND NOT is_read AND link = '/customer/ridemate/messages?with=' || p_booking_id;
$$;

-- 7. Disputes -------------------------------------------------------------------------------------------------------
-- A dispute is about how a booking ended. It keeps the booking as it is until a reviewer has looked at it.
CREATE OR REPLACE FUNCTION public.open_ride_dispute(p_booking_id UUID, p_details TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_other UUID; v_ref TEXT;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_b.status NOT IN ('IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER') OR v_b.updated_at < now() - interval '14 days' THEN
    RAISE EXCEPTION 'INVALID_STATUS: You can question a booking for 14 days after it ended' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_details, ''))) NOT BETWEEN 10 AND 2000 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Tell us what happened, in at least 10 characters' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.ride_safety_reports WHERE booking_id = p_booking_id AND reporter_id = v_uid AND category = 'dispute' AND status IN ('OPEN', 'IN_REVIEW')) THEN
    RAISE EXCEPTION 'ALREADY_OPEN: We are already checking this booking' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.ride_safety_reports WHERE reporter_id = v_uid AND created_at > now() - interval '1 day') >= 10 THEN RAISE EXCEPTION 'RATE_LIMITED: Too many reports today' USING ERRCODE = 'P0001'; END IF;
  v_other := CASE WHEN v_b.passenger_id = v_uid THEN v_r.rider_id ELSE v_b.passenger_id END;
  INSERT INTO public.ride_safety_reports (reporter_id, reported_id, booking_id, category, details) VALUES (v_uid, v_other, p_booking_id, 'dispute', trim(p_details)) RETURNING report_reference INTO v_ref;
  INSERT INTO public.ride_booking_events (booking_id, old_status, new_status, actor_id) VALUES (p_booking_id, v_b.status, 'DISPUTED', v_uid);
  PERFORM private.ride_notify(v_other, 'BOOKING_DISPUTED', 'A booking is being checked', 'The other person does not agree with how booking ' || v_b.booking_reference || ' ended. Our team will look at it.', '/customer/ridemate/bookings/' || p_booking_id, 'dispute:' || v_ref);
  RETURN jsonb_build_object('report_reference', v_ref);
END;
$$;

-- The reviewer closes the dispute and may correct how the booking ended.
CREATE OR REPLACE FUNCTION public.resolve_ride_dispute(p_report_id UUID, p_booking_status TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_s public.ride_safety_reports%ROWTYPE; v_b public.ride_bookings%ROWTYPE; v_who UUID;
BEGIN
  IF length(trim(coalesce(p_note, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Resolution note required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_s FROM public.ride_safety_reports WHERE id = p_report_id AND category = 'dispute' FOR UPDATE;
  IF NOT FOUND OR v_s.status NOT IN ('OPEN', 'IN_REVIEW') THEN RAISE EXCEPTION 'NOT_FOUND: This dispute is already closed' USING ERRCODE = 'P0001'; END IF;
  IF v_admin IN (v_s.reporter_id, v_s.reported_id) THEN RAISE EXCEPTION 'FORBIDDEN: Another reviewer has to decide about your own booking' USING ERRCODE = 'P0001'; END IF;
  PERFORM 1 FROM public.rides r JOIN public.ride_bookings b ON b.ride_id = r.id WHERE b.id = v_s.booking_id FOR UPDATE OF r;
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = v_s.booking_id FOR UPDATE;
  IF p_booking_status IS NOT NULL AND p_booking_status <> v_b.status THEN
    IF p_booking_status NOT IN ('COMPLETED', 'NO_SHOW', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown result' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = v_b.id AND p.state NOT IN ('creating', 'ready', 'refunded')) THEN
      RAISE EXCEPTION 'PAYMENT_EXISTS: Money was paid for this booking. Settle it under Payments first.' USING ERRCODE = 'P0001';
    END IF;
    PERFORM private.set_ride_booking_status(v_b.id, p_booking_status, 'Corrected after a check by YatraSetu');
  END IF;
  UPDATE public.ride_safety_reports SET status = 'RESOLVED', resolution_note = trim(p_note), handled_by = v_admin, updated_at = now() WHERE id = p_report_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'RESOLVE_DISPUTE', v_s.report_reference, jsonb_build_object('booking', v_b.booking_reference, 'from', v_b.status, 'to', coalesce(p_booking_status, v_b.status), 'note', trim(p_note)));
  FOREACH v_who IN ARRAY ARRAY[v_s.reporter_id, v_s.reported_id] LOOP
    PERFORM private.ride_notify(v_who, 'BOOKING_DISPUTE_CLOSED', 'We checked your booking', 'Booking ' || v_b.booking_reference || CASE WHEN p_booking_status IS NOT NULL AND p_booking_status <> v_b.status THEN ' was corrected.' ELSE ' stays as it is.' END,
      '/customer/ridemate/bookings/' || v_b.id, 'dispute-closed:' || v_s.report_reference);
  END LOOP;
  RETURN jsonb_build_object('report_id', p_report_id, 'status', 'RESOLVED');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_reports(p_open_only boolean DEFAULT true, p_offset integer DEFAULT 0)
RETURNS SETOF jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', s.id, 'report_reference', s.report_reference, 'category', s.category, 'details', s.details,
      'status', s.status, 'resolution_note', s.resolution_note, 'created_at', s.created_at, 'reporter', a.display_name,
      'reported', z.display_name, 'reported_id', s.reported_id, 'booking_reference', b.booking_reference, 'booking_status', b.status)
    FROM public.ride_safety_reports s LEFT JOIN public.ride_members a ON a.user_id = s.reporter_id
    LEFT JOIN public.ride_members z ON z.user_id = s.reported_id LEFT JOIN public.ride_bookings b ON b.id = s.booking_id
    WHERE NOT p_open_only OR s.status IN ('OPEN', 'IN_REVIEW')
    ORDER BY (s.category = 'sos') DESC, s.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_ride_report(p_category text, p_details text, p_booking_id uuid DEFAULT NULL::uuid, p_block boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid UUID := auth.uid(); v_other UUID; v_ref TEXT;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: RideMate membership required' USING ERRCODE = 'P0001';
  END IF;
  IF p_category = 'dispute' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Open the booking to question how it ended' USING ERRCODE = 'P0001'; END IF;
  IF p_booking_id IS NOT NULL THEN
    IF NOT private.is_ride_booking_party(p_booking_id) THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
    SELECT CASE WHEN b.passenger_id = v_uid THEN r.rider_id ELSE b.passenger_id END INTO v_other
    FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = p_booking_id;
  END IF;
  IF (SELECT count(*) FROM public.ride_safety_reports WHERE reporter_id = v_uid AND created_at > now() - interval '1 day')
    >= (CASE WHEN p_category = 'sos' THEN 50 ELSE 10 END) THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many reports today' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_safety_reports (reporter_id, reported_id, booking_id, category, details)
  VALUES (v_uid, v_other, p_booking_id, p_category, trim(p_details)) RETURNING report_reference INTO v_ref;
  IF p_block AND v_other IS NOT NULL THEN
    INSERT INTO public.ride_blocks (blocker_id, blocked_id) VALUES (v_uid, v_other) ON CONFLICT DO NOTHING;
  END IF;
  RETURN jsonb_build_object('report_reference', v_ref);
END;
$$;


-- 8. Trip links -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_ride_trip_share(p_booking_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_token TEXT; v_until TIMESTAMPTZ; v_id UUID;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  IF v_b.status NOT IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') THEN RAISE EXCEPTION 'INVALID_STATUS: You can share a trip once your seat is confirmed' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ride_trip_shares WHERE booking_id = p_booking_id AND owner_id = auth.uid() AND revoked_at IS NULL AND expires_at > now()) >= 5 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You have 5 links for this trip. Stop one before you make another.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  v_until := greatest(coalesce(v_r.estimated_arrival_at, v_r.departure_at + interval '6 hours'), now()) + interval '6 hours';
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO public.ride_trip_shares (booking_id, owner_id, token_hash, expires_at) VALUES (p_booking_id, auth.uid(), sha256(convert_to(v_token, 'UTF8')), v_until) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'token', v_token, 'expires_at', v_until);
END;
$$;
CREATE OR REPLACE FUNCTION public.get_ride_trip_shares(p_booking_id UUID)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', id, 'created_at', created_at, 'expires_at', expires_at, 'open_count', open_count, 'last_opened_at', last_opened_at)
  FROM public.ride_trip_shares WHERE booking_id = p_booking_id AND owner_id = auth.uid() AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at, id;
$$;
CREATE OR REPLACE FUNCTION public.revoke_ride_trip_share(p_share_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_trip_shares SET revoked_at = now() WHERE id = p_share_id AND owner_id = auth.uid() AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: This link has already ended' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('revoked', true);
END;
$$;
-- Open to anybody who has the link. It never tells why a link does not work, and never shows a phone number, a surname or a code.
-- A driver's link shows the ride only: the passenger's places belong to the passenger.
CREATE OR REPLACE FUNCTION public.get_shared_ride_trip(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_s public.ride_trip_shares%ROWTYPE; v_out JSONB;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  UPDATE public.ride_trip_shares SET open_count = open_count + 1, last_opened_at = now()
  WHERE token_hash = sha256(convert_to(p_token, 'UTF8')) AND revoked_at IS NULL AND expires_at > now() RETURNING * INTO v_s;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('traveller', private.ride_public_person(v_s.owner_id)->>'name', 'is_driver', x.is_driver, 'status', b.status, 'expires_at', v_s.expires_at,
    'driver', CASE WHEN x.is_driver THEN NULL ELSE private.ride_public_person(r.rider_id)->>'name' END,
    'from', CASE WHEN x.is_driver THEN r.pickup_name ELSE b.pickup_name END, 'to', CASE WHEN x.is_driver THEN r.destination_name ELSE b.drop_name END,
    'departure_at', r.departure_at, 'estimated_arrival_at', r.estimated_arrival_at, 'started_at', b.started_at, 'completed_at', b.completed_at,
    'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model, 'vehicle_type', v.vehicle_type, 'registration', v.registration_number,
    'position', (SELECT jsonb_build_object('lat', l.lat, 'lon', l.lon, 'accuracy_meters', l.accuracy_meters, 'updated_at', l.updated_at) FROM public.ride_live_locations l
      WHERE l.ride_id = r.id AND b.status IN ('DRIVER_ARRIVED', 'IN_PROGRESS') AND EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.live_location_enabled AND NOT f.maintenance_mode)))
  INTO v_out FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id JOIN public.ride_vehicles v ON v.id = r.vehicle_id CROSS JOIN LATERAL (SELECT r.rider_id = v_s.owner_id AS is_driver) x
  WHERE b.id = v_s.booking_id;
  RETURN v_out;
END;
$$;

-- 9. Communities: built, and closed until the owner switches them on -------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag text, p_enabled boolean, p_note text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_enabled IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'college_rides_enabled', 'maintenance_mode') THEN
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

CREATE OR REPLACE FUNCTION public.get_ride_communities()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('enabled', f.college_rides_enabled AND NOT f.maintenance_mode, 'communities', CASE WHEN f.college_rides_enabled AND NOT f.maintenance_mode THEN
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'kind', g.kind, 'city', g.city, 'state', g.state, 'status', c.status, 'reason', c.rejection_reason,
        'places', CASE WHEN c.status = 'approved' THEN g.places ELSE '[]'::jsonb END) ORDER BY g.name), '[]'::jsonb)
      FROM public.ride_colleges g LEFT JOIN LATERAL (SELECT CASE WHEN m.status = 'approved' AND m.expires_at <= now() THEN 'expired' ELSE m.status END AS status, m.rejection_reason
        FROM public.ride_college_verifications m WHERE m.college_id = g.id AND m.user_id = auth.uid() ORDER BY m.created_at DESC LIMIT 1) c ON true WHERE g.is_active) ELSE '[]'::jsonb END)
  FROM public.ride_feature_flags f WHERE f.id = 1 AND auth.uid() IS NOT NULL;
$$;
CREATE OR REPLACE FUNCTION public.join_ride_community(p_community_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_kind TEXT;
BEGIN
  PERFORM private.require_ride_flag('college_rides_enabled');
  IF v_uid IS NULL OR NOT private.ride_member_ready(v_uid) THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  SELECT kind INTO v_kind FROM public.ride_colleges WHERE id = p_community_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Community not found' USING ERRCODE = 'P0001'; END IF;
  IF v_kind IN ('college', 'university') AND NOT private.ride_student_ready(v_uid) THEN
    RAISE EXCEPTION 'STUDENT_REQUIRED: Send your college ID under Verification first' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.ride_college_verifications WHERE user_id = v_uid AND created_at > now() - interval '30 days') >= 10 THEN RAISE EXCEPTION 'LIMIT_REACHED: Please try again next month' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_college_verifications SET status = 'expired' WHERE user_id = v_uid AND college_id = p_community_id AND status = 'approved' AND expires_at <= now();
  INSERT INTO public.ride_college_verifications (user_id, college_id) VALUES (v_uid, p_community_id) ON CONFLICT (user_id, college_id) WHERE status IN ('pending', 'approved') DO NOTHING;
  RETURN jsonb_build_object('community_id', p_community_id, 'status', 'pending');
END;
$$;
CREATE OR REPLACE FUNCTION public.leave_ride_community(p_community_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_college_verifications SET status = 'revoked', rejection_reason = 'Left by the member' WHERE user_id = auth.uid() AND college_id = p_community_id AND status IN ('pending', 'approved');
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: You are not a member' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('community_id', p_community_id, 'status', 'revoked');
END;
$$;
CREATE OR REPLACE FUNCTION public.review_college_verification(p_verification_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid(); v_v public.ride_college_verifications%ROWTYPE; v_name TEXT;
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_v FROM public.ride_college_verifications WHERE id = p_verification_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') OR v_v.status <> 'pending' THEN RAISE EXCEPTION 'INVALID_STATUS: This application was already decided' USING ERRCODE = 'P0001'; END IF;
  IF p_decision = 'rejected' AND length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_college_verifications SET status = p_decision, reviewed_by = v_admin, reviewed_at = now(), rejection_reason = CASE WHEN p_decision = 'rejected' THEN trim(p_reason) END,
    expires_at = CASE WHEN p_decision = 'approved' THEN now() + interval '1 year' END WHERE id = p_verification_id;
  SELECT name INTO v_name FROM public.ride_colleges WHERE id = v_v.college_id;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, v_v.user_id, 'REVIEW_COLLEGE_' || upper(p_decision), 'ride_college_verifications', p_verification_id, p_reason);
  PERFORM private.ride_notify(v_v.user_id, 'COMMUNITY_' || upper(p_decision), CASE WHEN p_decision = 'approved' THEN 'Welcome to ' || v_name ELSE 'Community membership declined' END,
    CASE WHEN p_decision = 'approved' THEN 'You can now see rides for members of this community.' ELSE v_name || ': ' || trim(p_reason) END, '/customer/ridemate/account#communities', 'community:' || p_verification_id);
  RETURN jsonb_build_object('verification_id', p_verification_id, 'status', p_decision);
END;
$$;
CREATE OR REPLACE FUNCTION public.revoke_college_verification(p_verification_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid(); v_user UUID;
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_college_verifications SET status = 'revoked', rejection_reason = trim(p_reason), reviewed_by = v_admin, reviewed_at = now() WHERE id = p_verification_id AND status = 'approved' RETURNING user_id INTO v_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, v_user, 'REVOKE_COLLEGE', 'ride_college_verifications', p_verification_id, trim(p_reason));
  RETURN jsonb_build_object('verification_id', p_verification_id, 'status', 'revoked');
END;
$$;
CREATE OR REPLACE FUNCTION public.get_ride_admin_communities()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'communities', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'kind', g.kind, 'city', g.city, 'state', g.state, 'is_active', g.is_active, 'places', g.places,
      'members', (SELECT count(*) FROM public.ride_college_verifications c WHERE c.college_id = g.id AND c.status = 'approved' AND (c.expires_at IS NULL OR c.expires_at > now()))) ORDER BY g.name), '[]'::jsonb) FROM public.ride_colleges g),
    'people', (SELECT coalesce(jsonb_agg(x.j), '[]'::jsonb) FROM (SELECT jsonb_build_object('id', c.id, 'user_id', c.user_id, 'name', m.display_name, 'community', g.name, 'status', c.status, 'student', private.ride_student_ready(c.user_id), 'created_at', c.created_at) AS j
      FROM public.ride_college_verifications c JOIN public.ride_colleges g ON g.id = c.college_id JOIN public.ride_members m ON m.user_id = c.user_id WHERE c.status IN ('pending', 'approved') ORDER BY c.status DESC, c.created_at LIMIT 100) x));
END;
$$;
CREATE OR REPLACE FUNCTION public.save_ride_community(p_id UUID, p_name TEXT, p_kind TEXT, p_city TEXT, p_state TEXT, p_active BOOLEAN, p_places JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_id UUID := p_id; v_places JSONB := coalesce(p_places, '[]'::jsonb);
BEGIN
  IF length(trim(coalesce(p_name, ''))) NOT BETWEEN 3 AND 120 OR length(trim(coalesce(p_city, ''))) NOT BETWEEN 2 AND 80 OR length(trim(coalesce(p_state, ''))) NOT BETWEEN 2 AND 60 OR p_active IS NULL
    OR p_kind IS NULL OR p_kind NOT IN ('college', 'university', 'workplace', 'other') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Fill in the name, kind, city and state' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(v_places) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_places) x WHERE NOT coalesce(length(x->>'name') BETWEEN 2 AND 80 AND (x->>'lat')::float8 BETWEEN 6 AND 38 AND (x->>'lon')::float8 BETWEEN 68 AND 98, false)) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Each meeting point needs a name and a place in India' USING ERRCODE = 'P0001';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.ride_colleges (name, kind, city, state, is_active, places) VALUES (trim(p_name), p_kind, trim(p_city), trim(p_state), p_active, v_places) RETURNING id INTO v_id;
  ELSE
    UPDATE public.ride_colleges SET name = trim(p_name), kind = p_kind, city = trim(p_city), state = trim(p_state), is_active = p_active, places = v_places, updated_at = now() WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SAVE_COMMUNITY', trim(p_name), jsonb_build_object('kind', p_kind, 'active', p_active, 'places', jsonb_array_length(v_places)));
  RETURN jsonb_build_object('id', v_id);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'VALIDATION_ERROR: This name is already used' USING ERRCODE = 'P0001';
END;
$$;

-- 10. Who may call what ---------------------------------------------------------------------------------------------
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE (n.nspname = 'private' AND p.proname IN ('in_ride_community', 'ride_open_to', 'lock_ride_users', 'book_ride_seat', 'requests_for_ride'))
      OR (n.nspname = 'public' AND p.proname IN ('create_ride', 'update_ride', 'change_ride_draft', 'get_ride_for_edit', 'reopen_ride', 'get_nearby_rides', 'get_nearby_ride_requests', 'create_passenger_ride_request', 'invite_ride_request', 'withdraw_ride_invite',
        'get_my_sent_ride_invites', 'accept_ride_invite', 'request_ride_booking', 'open_ride_dispute', 'resolve_ride_dispute', 'create_ride_trip_share', 'get_ride_trip_shares', 'revoke_ride_trip_share', 'get_shared_ride_trip',
        'get_ride_communities', 'join_ride_community', 'leave_ride_community', 'review_college_verification', 'revoke_college_verification', 'submit_college_verification', 'get_ride_admin_communities', 'save_ride_community')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.sig);
    -- submit_college_verification is the older form without these checks. The website never used it.
    IF f.nspname = 'public' AND f.proname <> 'submit_college_verification' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.get_shared_ride_trip(TEXT) TO anon;
