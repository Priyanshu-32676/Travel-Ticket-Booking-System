-- RideMate bookings, start codes, chat, live location, reviews and safety.
-- Every new capability is off by default. No money moves through this module.

-- 1. Switches and regions -----------------------------------------------------
ALTER TABLE public.ride_feature_flags
  ADD COLUMN bookings_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN chat_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN live_location_enabled BOOLEAN NOT NULL DEFAULT false;

-- Deny by default: a state without a row (or with is_enabled = false) cannot publish rides.
CREATE TABLE public.ride_regions (
  state TEXT PRIMARY KEY CHECK (state = lower(trim(state)) AND length(state) BETWEEN 2 AND 60),
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  motorcycle_enabled BOOLEAN NOT NULL DEFAULT false,
  scooter_enabled BOOLEAN NOT NULL DEFAULT false,
  car_enabled BOOLEAN NOT NULL DEFAULT false,
  compliance_note TEXT NOT NULL,
  updated_by UUID NOT NULL REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.ride_admin_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES auth.users(id),
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_admin_audit_created ON public.ride_admin_audit (created_at DESC);

-- 2. Ride preferences ---------------------------------------------------------
ALTER TABLE public.rides
  ADD COLUMN instant_booking BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN ac_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN smoking_allowed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN pets_allowed BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX idx_rides_rider ON public.rides (rider_id, departure_at DESC);

-- 3. Tables -------------------------------------------------------------------
-- from_fraction / to_fraction are positions along the driver's route (0 = start, 1 = end),
-- so passengers on different parts of the same route can share one seat.
CREATE TABLE public.ride_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT NOT NULL UNIQUE DEFAULT ('RB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  passenger_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 6),
  pickup_name TEXT NOT NULL CHECK (length(pickup_name) BETWEEN 2 AND 200),
  pickup_lat DOUBLE PRECISION NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lon DOUBLE PRECISION NOT NULL CHECK (pickup_lon BETWEEN -180 AND 180),
  drop_name TEXT NOT NULL CHECK (length(drop_name) BETWEEN 2 AND 200),
  drop_lat DOUBLE PRECISION NOT NULL CHECK (drop_lat BETWEEN -90 AND 90),
  drop_lon DOUBLE PRECISION NOT NULL CHECK (drop_lon BETWEEN -180 AND 180),
  from_fraction DOUBLE PRECISION NOT NULL CHECK (from_fraction BETWEEN 0 AND 1),
  to_fraction DOUBLE PRECISION NOT NULL CHECK (to_fraction BETWEEN 0 AND 1),
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN (
    'REQUESTED', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'DRIVER_ARRIVED', 'IN_PROGRESS',
    'COMPLETED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER', 'NO_SHOW'
  )),
  note TEXT NULL CHECK (length(note) <= 300),
  status_reason TEXT NULL CHECK (length(status_reason) <= 300),
  idempotency_key UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  arrived_at TIMESTAMPTZ NULL,
  started_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_fraction < to_fraction),
  UNIQUE (passenger_id, idempotency_key)
);
CREATE UNIQUE INDEX uq_ride_bookings_live ON public.ride_bookings (ride_id, passenger_id)
  WHERE status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS');
CREATE INDEX idx_ride_bookings_ride ON public.ride_bookings (ride_id, status);
CREATE INDEX idx_ride_bookings_passenger ON public.ride_bookings (passenger_id, created_at DESC);

CREATE TABLE public.ride_booking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.ride_bookings(id) ON DELETE CASCADE,
  old_status TEXT NULL,
  new_status TEXT NOT NULL,
  actor_id UUID NULL REFERENCES auth.users(id),
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_booking_events ON public.ride_booking_events (booking_id, created_at);

-- Never readable by any client role. Holds only a salted hash.
CREATE TABLE public.ride_start_codes (
  booking_id UUID PRIMARY KEY REFERENCES public.ride_bookings(id) ON DELETE CASCADE,
  salt UUID NOT NULL,
  code_hash BYTEA NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  issued_count INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE public.ride_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.ride_bookings(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_messages_booking ON public.ride_messages (booking_id, created_at);

-- Last position only. History is deliberately not kept.
CREATE TABLE public.ride_live_locations (
  ride_id UUID PRIMARY KEY REFERENCES public.rides(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  accuracy_meters INTEGER NULL CHECK (accuracy_meters >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.ride_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.ride_bookings(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NULL CHECK (length(comment) <= 500),
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, reviewer_id),
  CHECK (reviewer_id <> reviewee_id)
);
CREATE INDEX idx_ride_reviews_reviewee ON public.ride_reviews (reviewee_id);

CREATE TABLE public.ride_blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE public.ride_safety_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_reference TEXT NOT NULL UNIQUE DEFAULT ('RS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  booking_id UUID NULL REFERENCES public.ride_bookings(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('sos', 'unsafe_driving', 'wrong_vehicle', 'harassment', 'no_show', 'fake_profile', 'other')),
  details TEXT NOT NULL CHECK (length(details) BETWEEN 3 AND 2000),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED')),
  resolution_note TEXT NULL,
  handled_by UUID NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ride_reports_status ON public.ride_safety_reports (status, created_at DESC);

CREATE TABLE public.ride_emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (phone ~ '^\+?[0-9]{10,15}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, phone)
);

-- 4. Private helpers ----------------------------------------------------------
CREATE FUNCTION private.require_ride_flag(p_flag TEXT)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_f JSONB;
BEGIN
  SELECT to_jsonb(f) INTO v_f FROM public.ride_feature_flags f WHERE f.id = 1;
  IF v_f IS NULL OR (v_f->>'maintenance_mode')::boolean OR NOT coalesce((v_f->>p_flag)::boolean, false) THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: This RideMate feature is not available yet' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE FUNCTION private.require_ride_admin()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(private.is_ride_reviewer(), false) THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001';
  END IF;
  RETURN auth.uid();
END;
$$;

CREATE FUNCTION private.is_two_wheeler(p_type TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT p_type IN ('motorcycle', 'scooter', 'electric_motorcycle', 'electric_scooter');
$$;

CREATE FUNCTION private.is_ride_booking_party(p_booking_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
    WHERE b.id = p_booking_id AND auth.uid() IN (b.passenger_id, r.rider_id)
  );
$$;

CREATE FUNCTION private.can_view_ride_location(p_ride_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.rides r WHERE r.id = p_ride_id AND r.rider_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.ride_bookings b
      WHERE b.ride_id = p_ride_id AND b.passenger_id = auth.uid()
        AND b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')
    );
$$;

CREATE FUNCTION private.ride_blocked(p_a UUID, p_b UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ride_blocks
    WHERE (blocker_id = p_a AND blocked_id = p_b) OR (blocker_id = p_b AND blocked_id = p_a)
  );
$$;

-- Seats free on every part of the route between two positions.
CREATE FUNCTION private.ride_free_seats(p_ride_id UUID, p_from DOUBLE PRECISION, p_to DOUBLE PRECISION)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH held AS (
    SELECT from_fraction AS f, to_fraction AS t, seats FROM public.ride_bookings
    WHERE ride_id = p_ride_id AND status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')
      AND from_fraction < p_to AND to_fraction > p_from
  ), points AS (
    SELECT p_from AS p UNION SELECT f FROM held WHERE f > p_from
  )
  SELECT r.seats_offered - coalesce((
    SELECT max((SELECT coalesce(sum(h.seats), 0) FROM held h WHERE h.f <= points.p AND h.t > points.p)) FROM points
  ), 0)::integer
  FROM public.rides r WHERE r.id = p_ride_id;
$$;

-- First name only: other members never see a full name before or after booking.
CREATE FUNCTION private.ride_public_person(p_user_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH visible AS (
    SELECT rv.rating FROM public.ride_reviews rv
    WHERE rv.reviewee_id = p_user_id AND NOT rv.is_hidden
      AND (rv.created_at < now() - interval '7 days'
        OR EXISTS (SELECT 1 FROM public.ride_reviews o WHERE o.booking_id = rv.booking_id AND o.reviewer_id = p_user_id))
  )
  SELECT jsonb_build_object(
    'name', split_part(trim(m.display_name), ' ', 1),
    'verified', m.membership_status = 'active' AND m.identity_verification_status = 'approved',
    'rating', (SELECT round(avg(rating), 1) FROM visible),
    'review_count', (SELECT count(*) FROM visible),
    'completed_rides', (
      SELECT count(*) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
      WHERE b.status = 'COMPLETED' AND p_user_id IN (b.passenger_id, r.rider_id)
    )
  ) FROM public.ride_members m WHERE m.user_id = p_user_id;
$$;

CREATE FUNCTION private.mask_registration(p_reg TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT left(p_reg, 4) || ' ** ' || right(p_reg, 4);
$$;

CREATE FUNCTION private.ride_notify(p_user_id UUID, p_event TEXT, p_title TEXT, p_body TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.ride_notifications (user_id, event_type, title, body) VALUES (p_user_id, p_event, p_title, p_body);
$$;

CREATE FUNCTION private.set_ride_booking_status(p_booking_id UUID, p_status TEXT, p_reason TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old TEXT; v_ride UUID;
BEGIN
  SELECT status, ride_id INTO v_old, v_ride FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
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
END;
$$;

-- Locks the ride first, then the booking, so every caller takes locks in the same order.
CREATE FUNCTION private.lock_ride_booking(p_booking_id UUID)
RETURNS public.ride_bookings LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE;
BEGIN
  IF NOT private.is_ride_booking_party(p_booking_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;
  PERFORM 1 FROM public.rides r JOIN public.ride_bookings b ON b.ride_id = r.id WHERE b.id = p_booking_id FOR UPDATE OF r;
  SELECT * INTO v_b FROM public.ride_bookings WHERE id = p_booking_id FOR UPDATE;
  RETURN v_b;
END;
$$;

CREATE FUNCTION private.passenger_has_overlap(p_passenger UUID, p_ride_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH target AS (
    SELECT departure_at AS s, coalesce(estimated_arrival_at, departure_at + interval '2 hours') AS e
    FROM public.rides WHERE id = p_ride_id
  )
  SELECT EXISTS (
    SELECT 1 FROM public.rides r, target t
    WHERE r.id <> p_ride_id AND r.departure_at < t.e
      AND coalesce(r.estimated_arrival_at, r.departure_at + interval '2 hours') > t.s
      AND (
        (r.rider_id = p_passenger AND r.status IN ('PUBLISHED', 'IN_PROGRESS'))
        OR EXISTS (
          SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id AND b.passenger_id = p_passenger
            AND b.status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')
        )
      )
  );
$$;

CREATE FUNCTION private.ride_driver_ready(p_user_id UUID, p_vehicle_id UUID, p_on DATE)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = p_user_id AND m.membership_status = 'active')
    AND EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.id = p_vehicle_id AND v.owner_id = p_user_id AND v.is_active AND v.verification_status = 'approved')
    AND EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.owner_id = p_user_id AND d.doc_category = 'driving_licence' AND d.status = 'approved' AND d.expires_at >= p_on)
    AND EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.vehicle_id = p_vehicle_id AND d.doc_category = 'insurance' AND d.status = 'approved' AND d.expires_at >= p_on)
    AND EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.vehicle_id = p_vehicle_id AND d.doc_category = 'rc' AND d.status = 'approved' AND (d.expires_at IS NULL OR d.expires_at >= p_on));
$$;

REVOKE ALL ON FUNCTION
  private.require_ride_flag(TEXT), private.require_ride_admin(), private.is_two_wheeler(TEXT),
  private.is_ride_booking_party(UUID), private.can_view_ride_location(UUID), private.ride_blocked(UUID, UUID),
  private.ride_free_seats(UUID, DOUBLE PRECISION, DOUBLE PRECISION), private.ride_public_person(UUID),
  private.mask_registration(TEXT), private.ride_notify(UUID, TEXT, TEXT, TEXT),
  private.set_ride_booking_status(UUID, TEXT, TEXT), private.lock_ride_booking(UUID),
  private.passenger_has_overlap(UUID, UUID), private.ride_driver_ready(UUID, UUID, DATE)
FROM PUBLIC, anon, authenticated;
-- Used inside RLS policies, so the querying role must be able to run them.
GRANT EXECUTE ON FUNCTION private.is_ride_booking_party(UUID), private.can_view_ride_location(UUID) TO authenticated;

-- 5. Row level security -------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ride_regions', 'ride_admin_audit', 'ride_bookings', 'ride_booking_events', 'ride_start_codes',
    'ride_messages', 'ride_live_locations', 'ride_reviews', 'ride_blocks', 'ride_safety_reports', 'ride_emergency_contacts']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END;
$$;

-- Only what Realtime and simple owner lists need. Everything else goes through RPCs.
GRANT SELECT ON public.ride_messages, public.ride_live_locations TO authenticated;
CREATE POLICY ride_messages_party ON public.ride_messages FOR SELECT TO authenticated
  USING (private.is_ride_booking_party(booking_id));
CREATE POLICY ride_live_locations_party ON public.ride_live_locations FOR SELECT TO authenticated
  USING (private.can_view_ride_location(ride_id));

GRANT SELECT, DELETE ON public.ride_emergency_contacts TO authenticated;
GRANT INSERT (user_id, name, phone) ON public.ride_emergency_contacts TO authenticated;
CREATE POLICY ride_contacts_own ON public.ride_emergency_contacts FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE FUNCTION private.limit_ride_contacts()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- This runs before the RLS check: say nothing about another member's list.
  IF NEW.user_id IS DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_contacts:' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM public.ride_emergency_contacts WHERE user_id = NEW.user_id) >= 3 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can save up to 3 emergency contacts' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.limit_ride_contacts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ride_contacts_limit BEFORE INSERT ON public.ride_emergency_contacts
  FOR EACH ROW EXECUTE FUNCTION private.limit_ride_contacts();

ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_messages, public.ride_live_locations, public.ride_notifications;

-- 6. Publishing ---------------------------------------------------------------
-- The route comes from the driver's browser, so it is checked against the ride's own
-- endpoints and stays marked provisional.
CREATE FUNCTION public.configure_ride(p_ride_id UUID, p_route JSONB, p_options JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_r public.rides%ROWTYPE;
  v_n INTEGER;
  v_line extensions.geometry;
  v_len DOUBLE PRECISION;
  v_direct DOUBLE PRECISION;
  v_secs INTEGER := (p_route->>'duration_seconds')::numeric::integer;
BEGIN
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS: Only a draft can be changed here' USING ERRCODE = 'P0001'; END IF;

  v_n := CASE WHEN jsonb_typeof(p_route->'coordinates') = 'array' THEN jsonb_array_length(p_route->'coordinates') ELSE 0 END;
  IF v_n NOT BETWEEN 2 AND 5000 OR v_secs IS NULL OR v_secs NOT BETWEEN 60 AND 172800 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A valid road route is required' USING ERRCODE = 'P0001';
  END IF;
  SELECT extensions.ST_SetSRID(extensions.ST_MakeLine(extensions.ST_MakePoint((c->>1)::float8, (c->>0)::float8) ORDER BY o), 4326)
    INTO v_line FROM jsonb_array_elements(p_route->'coordinates') WITH ORDINALITY AS x(c, o);
  v_len := extensions.ST_Length(v_line::extensions.geography);
  v_direct := extensions.ST_Distance(v_r.pickup_point, v_r.destination_point);
  IF NOT extensions.ST_DWithin(extensions.ST_StartPoint(v_line)::extensions.geography, v_r.pickup_point, 2000)
    OR NOT extensions.ST_DWithin(extensions.ST_EndPoint(v_line)::extensions.geography, v_r.destination_point, 2000)
    OR v_len > v_direct * 4 + 20000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: The route does not match the selected locations' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
  VALUES (p_ride_id, extensions.ST_SimplifyPreserveTopology(v_line, 0.0001)::extensions.geography, true)
  ON CONFLICT (ride_id) DO UPDATE SET route_line = EXCLUDED.route_line, is_provisional = true;

  UPDATE public.rides SET
    route_distance_meters = greatest(1, round(v_len))::integer,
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
  RETURN jsonb_build_object('ride_id', p_ride_id, 'route_distance_meters', round(v_len));
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_ride(p_ride_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_type TEXT; v_state TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  IF NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_uid::text, 0));
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status <> 'DRAFT' THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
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

CREATE OR REPLACE FUNCTION public.update_ride(
  p_ride_id UUID, p_departure_at TIMESTAMPTZ DEFAULT NULL, p_seats_offered INTEGER DEFAULT NULL,
  p_waiting_time_minutes INTEGER DEFAULT NULL, p_notes TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_r public.rides%ROWTYPE; v_capacity INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.rider_id <> v_uid THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('DRAFT', 'PUBLISHED') THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = 'P0001'; END IF;
  IF p_departure_at IS DISTINCT FROM v_r.departure_at AND p_departure_at IS NOT NULL THEN
    IF p_departure_at <= clock_timestamp() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Departure must be in the future' USING ERRCODE = 'P0001'; END IF;
    -- A published time is what passengers agreed to and what document dates were checked against.
    IF v_r.status = 'PUBLISHED' THEN
      RAISE EXCEPTION 'INVALID_STATUS: Cancel and publish again to change the departure time' USING ERRCODE = 'P0001';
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
  RETURN jsonb_build_object('ride_id', p_ride_id, 'updated', true);
END;
$$;

CREATE FUNCTION private.cancel_ride_and_bookings(p_ride_id UUID, p_reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    PERFORM private.ride_notify(v_b.passenger_id, 'RIDE_CANCELLED', 'Ride cancelled', 'Ride ' || v_ref || ' was cancelled. Please look for another ride.');
  END LOOP;
  UPDATE public.rides SET status = 'CANCELLED', cancellation_reason = left(trim(p_reason), 300), updated_at = now() WHERE id = p_ride_id;
  DELETE FROM public.ride_live_locations WHERE ride_id = p_ride_id;
  INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
  VALUES (p_ride_id, v_old, 'CANCELLED', auth.uid(), left(trim(p_reason), 300));
END;
$$;
REVOKE ALL ON FUNCTION private.cancel_ride_and_bookings(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- A member who is suspended, rejected or leaves cannot keep open rides or seats.
CREATE FUNCTION private.close_rides_of_inactive_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_x RECORD;
BEGIN
  FOR v_x IN SELECT id FROM public.rides WHERE rider_id = NEW.user_id AND status IN ('DRAFT', 'PUBLISHED', 'FULL') ORDER BY id LOOP
    PERFORM private.cancel_ride_and_bookings(v_x.id, 'Driver membership is no longer active');
  END LOOP;
  FOR v_x IN SELECT b.id, b.booking_reference, r.rider_id FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
    WHERE b.passenger_id = NEW.user_id AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') ORDER BY r.id FOR UPDATE OF r LOOP
    PERFORM private.set_ride_booking_status(v_x.id, 'CANCELLED_BY_PASSENGER', 'Passenger membership is no longer active');
    PERFORM private.ride_notify(v_x.rider_id, 'BOOKING_CANCELLED', 'Booking cancelled', 'Booking ' || v_x.booking_reference || ' was cancelled.');
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.close_rides_of_inactive_member() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ride_member_inactive AFTER UPDATE OF membership_status ON public.ride_members
  FOR EACH ROW WHEN (NEW.membership_status IN ('suspended', 'rejected', 'deactivated') AND OLD.membership_status = 'active')
  EXECUTE FUNCTION private.close_rides_of_inactive_member();

CREATE OR REPLACE FUNCTION public.cancel_ride(p_ride_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid()) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.cancel_ride_and_bookings(p_ride_id, p_reason);
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'CANCELLED');
END;
$$;

-- Copies a published ride to other dates. Each copy passes every publish_ride check; one failure undoes all.
CREATE FUNCTION public.repeat_ride(p_ride_id UUID, p_departures TIMESTAMPTZ[])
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
      instant_booking, ac_available, smoking_allowed, pets_allowed)
    VALUES (v_uid, v_r.vehicle_id, v_r.pickup_name, v_r.pickup_address, v_r.pickup_lat, v_r.pickup_lon, v_r.pickup_city, v_r.pickup_state,
      v_r.destination_name, v_r.destination_address, v_r.destination_lat, v_r.destination_lon, v_r.destination_city, v_r.destination_state,
      v_at, v_at + make_interval(secs => v_r.route_duration_seconds), v_r.route_distance_meters, v_r.route_duration_seconds, v_r.existing_occupants, v_r.seats_offered,
      v_r.waiting_time_minutes, v_r.max_detour_meters, v_r.luggage_allowance, v_r.helmet_available, v_r.notes, v_r.visibility,
      v_r.instant_booking, v_r.ac_available, v_r.smoking_allowed, v_r.pets_allowed)
    RETURNING id INTO v_id;
    INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional)
    SELECT v_id, route_line, is_provisional FROM public.ride_route_geometry WHERE ride_id = p_ride_id;
    PERFORM public.publish_ride(v_id);
    v_count := v_count + 1;
  END LOOP;
  RETURN jsonb_build_object('created', v_count);
END;
$$;

-- 7. Search and details -------------------------------------------------------
DROP FUNCTION public.get_matching_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, INTEGER);
CREATE FUNCTION public.get_matching_rides(
  p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION, p_dest_lon DOUBLE PRECISION,
  p_desired_departure_at TIMESTAMPTZ,
  p_required_seats INTEGER DEFAULT 1,
  p_radius_meters INTEGER DEFAULT 5000,
  p_window_minutes INTEGER DEFAULT 180,
  p_offset INTEGER DEFAULT 0
)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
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
      AND r.status = 'PUBLISHED' AND r.visibility = 'PUBLIC' AND r.rider_id <> auth.uid()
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
    'is_provisional', x.is_provisional, 'visibility', x.visibility,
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

-- 8. Booking lifecycle --------------------------------------------------------
CREATE FUNCTION public.request_ride_booking(
  p_ride_id UUID, p_seats INTEGER,
  p_pickup_name TEXT, p_pickup_lat DOUBLE PRECISION, p_pickup_lon DOUBLE PRECISION,
  p_drop_name TEXT, p_drop_lat DOUBLE PRECISION, p_drop_lon DOUBLE PRECISION,
  p_note TEXT, p_idempotency_key UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_uid::text, 0));

  SELECT * INTO v_b FROM public.ride_bookings WHERE passenger_id = v_uid AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('booking_id', v_b.id, 'booking_reference', v_b.booking_reference, 'status', v_b.status);
  END IF;
  IF (SELECT count(*) FROM public.ride_bookings WHERE passenger_id = v_uid AND created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many requests. Please try again later' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id FOR UPDATE;
  IF NOT FOUND OR v_r.status <> 'PUBLISHED' OR v_r.visibility <> 'PUBLIC' OR v_r.departure_at <= clock_timestamp()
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

  -- Instant booking applies only when the driver would not need a longer detour than allowed.
  v_instant := v_r.instant_booking AND v_off <= greatest(500, v_r.max_detour_meters);
  INSERT INTO public.ride_bookings (ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon,
    from_fraction, to_fraction, note, idempotency_key, expires_at)
  VALUES (p_ride_id, v_uid, p_seats, trim(p_pickup_name), p_pickup_lat, p_pickup_lon, trim(p_drop_name), p_drop_lat, p_drop_lon,
    v_f, v_t, nullif(trim(p_note), ''), p_idempotency_key, least(v_r.departure_at, now() + interval '24 hours'))
  RETURNING * INTO v_b;
  INSERT INTO public.ride_booking_events (booking_id, new_status, actor_id) VALUES (v_b.id, 'REQUESTED', v_uid);
  IF v_instant THEN
    PERFORM private.set_ride_booking_status(v_b.id, 'CONFIRMED', NULL);
    PERFORM private.ride_notify(v_uid, 'BOOKING_CONFIRMED', 'Seat confirmed', 'Your seat on ' || v_r.ride_reference || ' is confirmed.');
  END IF;
  PERFORM private.ride_notify(v_r.rider_id, CASE WHEN v_instant THEN 'BOOKING_CONFIRMED' ELSE 'RIDE_REQUEST' END,
    CASE WHEN v_instant THEN 'New passenger confirmed' ELSE 'New ride request' END,
    p_seats || ' seat(s) on ' || v_r.ride_reference || '.');
  RETURN jsonb_build_object('booking_id', v_b.id, 'booking_reference', v_b.booking_reference,
    'status', CASE WHEN v_instant THEN 'CONFIRMED' ELSE 'REQUESTED' END);
END;
$$;

CREATE FUNCTION public.respond_ride_booking(p_booking_id UUID, p_accept BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_new TEXT; v_passenger UUID;
BEGIN
  PERFORM private.require_ride_flag('bookings_enabled');
  IF NOT private.is_ride_booking_party(p_booking_id) THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  -- Same lock order as request_ride_booking: passenger, then ride, then booking.
  SELECT passenger_id INTO v_passenger FROM public.ride_bookings WHERE id = p_booking_id;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_user:' || v_passenger::text, 0));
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
    'Your request ' || v_b.booking_reference || CASE WHEN p_accept THEN ' was accepted.' ELSE ' was declined.' END);
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', v_new);
END;
$$;

CREATE FUNCTION public.cancel_ride_booking(p_booking_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    'BOOKING_CANCELLED', 'Booking cancelled', 'Booking ' || v_b.booking_reference || ' was cancelled.');
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', v_new);
END;
$$;

-- Driver-only steps: ARRIVED, NO_SHOW, COMPLETED. IN_PROGRESS needs the passenger's code.
CREATE FUNCTION public.advance_ride_booking(p_booking_id UUID, p_status TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_r.rider_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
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
      WHEN 'NO_SHOW' THEN 'Report a problem if this is not correct.' ELSE 'You can now rate your ride.' END);
  IF v_r.status = 'IN_PROGRESS' AND NOT EXISTS (
    SELECT 1 FROM public.ride_bookings WHERE ride_id = v_r.id AND status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')
  ) THEN
    UPDATE public.rides SET status = 'COMPLETED', updated_at = now() WHERE id = v_r.id;
    INSERT INTO public.ride_status_history (ride_id, old_status, new_status, changed_by, reason)
    VALUES (v_r.id, 'IN_PROGRESS', 'COMPLETED', auth.uid(), 'All passengers dropped');
    DELETE FROM public.ride_live_locations WHERE ride_id = v_r.id;
  END IF;
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', p_status);
END;
$$;

CREATE FUNCTION public.issue_ride_start_code(p_booking_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_dep TIMESTAMPTZ; v_code TEXT; v_salt UUID := gen_random_uuid(); v_count INTEGER;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  IF v_b.passenger_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  SELECT departure_at INTO v_dep FROM public.rides WHERE id = v_b.ride_id;
  IF v_b.status NOT IN ('CONFIRMED', 'DRIVER_ARRIVED') OR clock_timestamp() < v_dep - interval '2 hours' THEN
    RAISE EXCEPTION 'INVALID_STATUS: The start code is available from 2 hours before departure' USING ERRCODE = 'P0001';
  END IF;
  -- gen_random_uuid() is cryptographically random; its first 12 hex digits carry no version bits.
  v_code := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint) % 1000000)::text, 6, '0');
  INSERT INTO public.ride_start_codes (booking_id, salt, code_hash, expires_at)
  VALUES (p_booking_id, v_salt, sha256(convert_to(v_salt::text || v_code, 'UTF8')), clock_timestamp() + interval '30 minutes')
  ON CONFLICT (booking_id) DO UPDATE SET salt = EXCLUDED.salt, code_hash = EXCLUDED.code_hash, attempts = 0,
    issued_count = public.ride_start_codes.issued_count + 1, expires_at = EXCLUDED.expires_at
  RETURNING issued_count INTO v_count;
  IF v_count > 10 THEN RAISE EXCEPTION 'RATE_LIMITED: Too many codes requested' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('code', v_code, 'expires_in_minutes', 30);
END;
$$;

-- Wrong codes return a result instead of raising: an exception would roll back the attempt count.
CREATE FUNCTION public.verify_ride_start_code(p_booking_id UUID, p_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_c public.ride_start_codes%ROWTYPE;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_r.rider_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_b.status <> 'DRIVER_ARRIVED' THEN RAISE EXCEPTION 'INVALID_STATUS: Mark yourself as arrived first' USING ERRCODE = 'P0001'; END IF;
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
  PERFORM private.ride_notify(v_b.passenger_id, 'RIDE_STARTED', 'Ride started', 'Have a safe journey.');
  RETURN jsonb_build_object('verified', true, 'status', 'IN_PROGRESS');
END;
$$;

CREATE FUNCTION public.get_my_ride_bookings(p_as TEXT DEFAULT 'passenger', p_booking_id UUID DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', b.id, 'booking_reference', b.booking_reference, 'ride_id', r.id, 'ride_reference', r.ride_reference,
    'role', CASE WHEN r.rider_id = auth.uid() THEN 'driver' ELSE 'passenger' END,
    'status', CASE WHEN b.status = 'REQUESTED' AND b.expires_at <= now() THEN 'EXPIRED' ELSE b.status END,
    'status_reason', b.status_reason, 'note', b.note, 'seats', b.seats,
    'pickup_name', b.pickup_name, 'drop_name', b.drop_name,
    'pickup_lat', CASE WHEN x.exact THEN b.pickup_lat END, 'pickup_lon', CASE WHEN x.exact THEN b.pickup_lon END,
    'drop_lat', CASE WHEN x.exact THEN b.drop_lat END, 'drop_lon', CASE WHEN x.exact THEN b.drop_lon END,
    'departure_at', r.departure_at, 'estimated_arrival_at', r.estimated_arrival_at,
    'waiting_time_minutes', r.waiting_time_minutes, 'arrived_at', b.arrived_at, 'created_at', b.created_at,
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

-- 9. Chat, live location, reviews, safety -------------------------------------
CREATE FUNCTION public.send_ride_message(p_booking_id UUID, p_body TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  RETURN jsonb_build_object('message_id', v_id);
END;
$$;

CREATE FUNCTION public.mark_ride_messages_read(p_booking_id UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.ride_messages SET read_at = now()
  WHERE booking_id = p_booking_id AND sender_id <> auth.uid() AND read_at IS NULL AND private.is_ride_booking_party(p_booking_id);
$$;

CREATE FUNCTION public.update_ride_location(p_ride_id UUID, p_lat DOUBLE PRECISION, p_lon DOUBLE PRECISION, p_accuracy_meters INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.rides%ROWTYPE;
BEGIN
  PERFORM private.require_ride_flag('live_location_enabled');
  SELECT * INTO v_r FROM public.rides WHERE id = p_ride_id AND rider_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Ride not found' USING ERRCODE = 'P0001'; END IF;
  IF v_r.status NOT IN ('PUBLISHED', 'IN_PROGRESS')
    OR now() NOT BETWEEN v_r.departure_at - interval '1 hour' AND coalesce(v_r.estimated_arrival_at, v_r.departure_at) + interval '6 hours'
    OR NOT EXISTS (SELECT 1 FROM public.ride_bookings WHERE ride_id = p_ride_id AND status IN ('CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN
    RAISE EXCEPTION 'INVALID_STATUS: Location sharing is only available around an active ride' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_live_locations (ride_id, lat, lon, accuracy_meters, updated_at)
  VALUES (p_ride_id, p_lat, p_lon, p_accuracy_meters, clock_timestamp())
  ON CONFLICT (ride_id) DO UPDATE SET lat = EXCLUDED.lat, lon = EXCLUDED.lon, accuracy_meters = EXCLUDED.accuracy_meters, updated_at = EXCLUDED.updated_at
  WHERE public.ride_live_locations.updated_at < clock_timestamp() - interval '5 seconds';
  RETURN jsonb_build_object('sharing', true);
END;
$$;

CREATE FUNCTION public.stop_ride_location(p_ride_id UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.ride_live_locations l USING public.rides r
  WHERE l.ride_id = p_ride_id AND r.id = l.ride_id AND r.rider_id = auth.uid();
$$;

CREATE FUNCTION public.submit_ride_review(p_booking_id UUID, p_rating INTEGER, p_comment TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_driver UUID;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  IF v_b.status <> 'COMPLETED' OR v_b.completed_at < now() - interval '14 days' THEN
    RAISE EXCEPTION 'INVALID_STATUS: Reviews are open for 14 days after a completed ride' USING ERRCODE = 'P0001';
  END IF;
  SELECT rider_id INTO v_driver FROM public.rides WHERE id = v_b.ride_id;
  INSERT INTO public.ride_reviews (booking_id, reviewer_id, reviewee_id, rating, comment)
  VALUES (p_booking_id, auth.uid(), CASE WHEN auth.uid() = v_driver THEN v_b.passenger_id ELSE v_driver END, p_rating, nullif(trim(p_comment), ''))
  ON CONFLICT (booking_id, reviewer_id) DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_REVIEWED: You have already reviewed this ride' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('reviewed', true);
END;
$$;

-- Works even when RideMate is in maintenance: safety reporting is never switched off.
CREATE FUNCTION public.submit_ride_report(p_category TEXT, p_details TEXT, p_booking_id UUID DEFAULT NULL, p_block BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_other UUID; v_ref TEXT;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'FORBIDDEN: RideMate membership required' USING ERRCODE = 'P0001';
  END IF;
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

CREATE FUNCTION public.get_my_ride_reports()
RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('report_reference', report_reference, 'category', category, 'status', status, 'created_at', created_at)
  FROM public.ride_safety_reports WHERE reporter_id = auth.uid() ORDER BY created_at DESC LIMIT 20;
$$;

-- 10. Administration (designated reviewers only) ------------------------------
CREATE FUNCTION public.confirm_ride_member_phone(p_user_id UUID, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_note, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say how the number was checked' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET phone_verified_at = now(), updated_at = now() WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason)
  VALUES (v_admin, p_user_id, 'CONFIRM_PHONE', 'ride_members', p_user_id, trim(p_note));
  RETURN jsonb_build_object('user_id', p_user_id, 'phone_verified', true);
END;
$$;

CREATE FUNCTION public.get_ride_admin_overview()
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
      'open_reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW'))
    ),
    'phone_pending', (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'display_name', m.display_name, 'phone', p.phone)), '[]'::jsonb)
      FROM (SELECT * FROM public.ride_members WHERE phone_verified_at IS NULL AND membership_status IN ('pending', 'active') ORDER BY created_at LIMIT 50) m
      JOIN public.profiles p ON p.id = m.user_id)
  );
END;
$$;

CREATE FUNCTION public.get_ride_admin_rides(p_status TEXT DEFAULT NULL, p_search TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', r.id, 'ride_reference', r.ride_reference, 'status', r.status, 'driver', m.display_name,
      'pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'departure_at', r.departure_at,
      'vehicle_type', v.vehicle_type, 'seats_offered', r.seats_offered, 'reserved_seats', r.reserved_seats)
    FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id LEFT JOIN public.ride_members m ON m.user_id = r.rider_id
    WHERE (p_status IS NULL OR r.status = p_status)
      AND (nullif(trim(p_search), '') IS NULL OR r.ride_reference = upper(trim(p_search))
        OR EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id AND b.booking_reference = upper(trim(p_search))))
    ORDER BY r.departure_at DESC, r.id LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE FUNCTION public.admin_cancel_ride(p_ride_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_driver UUID; v_ref TEXT;
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Reason required' USING ERRCODE = 'P0001'; END IF;
  SELECT rider_id, ride_reference INTO v_driver, v_ref FROM public.rides WHERE id = p_ride_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.cancel_ride_and_bookings(p_ride_id, p_reason);
  PERFORM private.ride_notify(v_driver, 'RIDE_CANCELLED', 'Ride cancelled by YatraSetu', 'Ride ' || v_ref || ' was cancelled: ' || left(trim(p_reason), 200));
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'CANCEL_RIDE', v_ref, jsonb_build_object('reason', trim(p_reason)));
  RETURN jsonb_build_object('ride_id', p_ride_id, 'status', 'CANCELLED');
END;
$$;

CREATE FUNCTION public.set_ride_feature_flag(p_flag TEXT, p_enabled BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_enabled IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'maintenance_mode') THEN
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

CREATE FUNCTION public.set_ride_region(p_state TEXT, p_enabled BOOLEAN, p_motorcycle BOOLEAN, p_scooter BOOLEAN, p_car BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_state TEXT := lower(trim(p_state));
BEGIN
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record the legal or compliance basis (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by)
  VALUES (v_state, p_enabled, p_motorcycle, p_scooter, p_car, trim(p_note), v_admin)
  ON CONFLICT (state) DO UPDATE SET is_enabled = EXCLUDED.is_enabled, motorcycle_enabled = EXCLUDED.motorcycle_enabled,
    scooter_enabled = EXCLUDED.scooter_enabled, car_enabled = EXCLUDED.car_enabled, compliance_note = EXCLUDED.compliance_note,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_REGION', v_state,
    jsonb_build_object('enabled', p_enabled, 'motorcycle', p_motorcycle, 'scooter', p_scooter, 'car', p_car, 'note', trim(p_note)));
  RETURN jsonb_build_object('state', v_state, 'enabled', p_enabled);
END;
$$;

CREATE FUNCTION public.get_ride_admin_reports(p_open_only BOOLEAN DEFAULT true, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', s.id, 'report_reference', s.report_reference, 'category', s.category, 'details', s.details,
      'status', s.status, 'resolution_note', s.resolution_note, 'created_at', s.created_at, 'reporter', a.display_name,
      'reported', z.display_name, 'reported_id', s.reported_id, 'booking_reference', b.booking_reference)
    FROM public.ride_safety_reports s LEFT JOIN public.ride_members a ON a.user_id = s.reporter_id
    LEFT JOIN public.ride_members z ON z.user_id = s.reported_id LEFT JOIN public.ride_bookings b ON b.id = s.booking_id
    WHERE NOT p_open_only OR s.status IN ('OPEN', 'IN_REVIEW')
    ORDER BY (s.category = 'sos') DESC, s.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE FUNCTION public.update_ride_report(p_report_id UUID, p_status TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_ref TEXT;
BEGIN
  IF p_status IN ('RESOLVED', 'DISMISSED') AND length(trim(coalesce(p_note, ''))) < 5 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Resolution note required' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_safety_reports SET status = p_status, resolution_note = coalesce(nullif(trim(p_note), ''), resolution_note),
    handled_by = v_admin, updated_at = now() WHERE id = p_report_id RETURNING report_reference INTO v_ref;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'UPDATE_REPORT', v_ref, jsonb_build_object('status', p_status, 'note', trim(p_note)));
  RETURN jsonb_build_object('report_id', p_report_id, 'status', p_status);
END;
$$;

-- 11. Scheduled clean-up (service role) ---------------------------------------
CREATE OR REPLACE FUNCTION public.expire_outdated_rides()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_rides INTEGER := 0; v_reqs INTEGER := 0; v_books INTEGER := 0; v_locs INTEGER := 0; v_msgs INTEGER := 0; v_r RECORD; v_b RECORD;
BEGIN
  FOR v_r IN SELECT id FROM public.rides WHERE status = 'PUBLISHED' AND departure_at < now() - interval '3 hours' ORDER BY id FOR UPDATE SKIP LOCKED LOOP
    FOR v_b IN SELECT id FROM public.ride_bookings WHERE ride_id = v_r.id AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED') LOOP
      PERFORM private.set_ride_booking_status(v_b.id, 'EXPIRED', 'Ride was not started');
      v_books := v_books + 1;
    END LOOP;
    UPDATE public.rides SET status = 'EXPIRED', updated_at = now() WHERE id = v_r.id;
    v_rides := v_rides + 1;
  END LOOP;
  FOR v_b IN SELECT b.id FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
    WHERE b.status = 'REQUESTED' AND b.expires_at < now() ORDER BY r.id FOR UPDATE OF r SKIP LOCKED LOOP
    PERFORM private.set_ride_booking_status(v_b.id, 'EXPIRED', 'No response in time');
    v_books := v_books + 1;
  END LOOP;
  UPDATE public.ride_passenger_requests SET status = 'EXPIRED', updated_at = now() WHERE status = 'OPEN' AND expires_at < now();
  GET DIAGNOSTICS v_reqs = ROW_COUNT;
  DELETE FROM public.ride_live_locations WHERE updated_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_locs = ROW_COUNT;
  -- Keep chat for 90 days after the ride, longer if a safety report needs it.
  DELETE FROM public.ride_messages m USING public.ride_bookings b, public.rides r
  WHERE b.id = m.booking_id AND r.id = b.ride_id AND r.departure_at < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.ride_safety_reports s WHERE s.booking_id = b.id AND s.status IN ('OPEN', 'IN_REVIEW'));
  GET DIAGNOSTICS v_msgs = ROW_COUNT;
  RETURN jsonb_build_object('expired_rides', v_rides, 'expired_requests', v_reqs, 'expired_bookings', v_books, 'removed_locations', v_locs, 'removed_messages', v_msgs);
END;
$$;

-- 12. Grants ------------------------------------------------------------------
DO $$
DECLARE f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN (
      'configure_ride', 'repeat_ride', 'get_matching_rides', 'request_ride_booking', 'respond_ride_booking', 'cancel_ride_booking', 'advance_ride_booking',
      'issue_ride_start_code', 'verify_ride_start_code', 'get_my_ride_bookings', 'send_ride_message', 'mark_ride_messages_read',
      'update_ride_location', 'stop_ride_location', 'submit_ride_review', 'submit_ride_report', 'get_my_ride_reports',
      'confirm_ride_member_phone', 'get_ride_admin_overview', 'get_ride_admin_rides', 'admin_cancel_ride', 'set_ride_feature_flag',
      'set_ride_region', 'get_ride_admin_reports', 'update_ride_report')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END;
$$;

-- Replaced by get_matching_rides, which respects blocks, direction and free seats per section.
REVOKE EXECUTE ON FUNCTION public.search_rides(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) FROM authenticated;
