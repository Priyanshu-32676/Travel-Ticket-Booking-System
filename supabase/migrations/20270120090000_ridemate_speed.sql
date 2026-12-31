-- RideMate stays fast with many members. The load test (supabase/tests/private/load.mjs) showed that some questions read whole tables.
-- Every answer stays exactly the same: this adds indexes and changes only how the database finds the rows.

-- 1. The notices of one member: newest first, and the unread ones
CREATE INDEX IF NOT EXISTS ride_notifications_member ON public.ride_notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ride_notifications_unread ON public.ride_notifications (user_id) WHERE NOT is_read;
CREATE INDEX IF NOT EXISTS ride_messages_unread ON public.ride_messages (booking_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS ride_vehicles_owner ON public.ride_vehicles (owner_id);
-- (SELECT auth.uid()) is asked once for the whole question, not once for each row.
ALTER POLICY ride_notifications_select ON public.ride_notifications USING (user_id = (SELECT auth.uid()));
ALTER POLICY ride_notifications_update ON public.ride_notifications USING (user_id = (SELECT auth.uid()));

-- 2. The bookings of one member, as passenger, as driver, or both. Each half has its own index.
CREATE FUNCTION private.ride_bookings_of(p_user UUID, p_passenger BOOLEAN DEFAULT true, p_driver BOOLEAN DEFAULT true) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER ROWS 20 SET search_path = '' AS $$
  SELECT b.id FROM public.ride_bookings b WHERE p_passenger AND b.passenger_id = p_user
  UNION SELECT b.id FROM public.rides r JOIN public.ride_bookings b ON b.ride_id = r.id WHERE p_driver AND r.rider_id = p_user;
$$;
REVOKE ALL ON FUNCTION private.ride_bookings_of(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;

-- 3. The same functions with the new way to find the rows. A changed original stops the migration.
DO $do$
DECLARE c RECORD; v_old TEXT; v_new TEXT;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('private.ride_public_person(uuid)',
      $a$SELECT count(*) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
      WHERE b.status = 'COMPLETED' AND p_user_id IN (b.passenger_id, r.rider_id)$a$,
      $a$SELECT count(*) FROM private.ride_bookings_of(p_user_id) o(id) JOIN public.ride_bookings b ON b.id = o.id WHERE b.status = 'COMPLETED'$a$),
    ('public.get_my_ride_counts()',
      $a$FROM public.ride_messages m JOIN public.ride_bookings b ON b.id = m.booking_id JOIN public.rides r ON r.id = b.ride_id
      WHERE auth.uid() IN (b.passenger_id, r.rider_id) AND m.sender_id <> auth.uid()$a$,
      $a$FROM private.ride_bookings_of(auth.uid()) o(id) JOIN public.ride_messages m ON m.booking_id = o.id
      WHERE m.sender_id <> auth.uid()$a$),
    ('public.get_my_ride_conversations(integer)',
      $a$FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
  LEFT JOIN LATERAL$a$,
      $a$FROM private.ride_bookings_of(auth.uid()) o(id) JOIN public.ride_bookings b ON b.id = o.id JOIN public.rides r ON r.id = b.ride_id
  LEFT JOIN LATERAL$a$),
    ('public.get_my_ride_bookings(text,uuid,integer)',
      $a$WHERE auth.uid() IS NOT NULL
    AND CASE$a$,
      $a$WHERE auth.uid() IS NOT NULL
    AND b.id IN (SELECT p_booking_id UNION ALL SELECT o FROM private.ride_bookings_of(auth.uid(), p_as IS DISTINCT FROM 'driver', p_as IS NOT DISTINCT FROM 'driver') o WHERE p_booking_id IS NULL)
    AND CASE$a$),
    -- Search: first the few rides of the wanted hours, then their roads. Before, the road of every ride of the past was measured too.
    -- The box around a road is compared before the road itself, and OFFSET 0 keeps this order.
    ('public.get_matching_rides(double precision,double precision,double precision,double precision,timestamp with time zone,integer,integer,integer,integer)',
      $a$FROM public.rides r JOIN public.ride_route_geometry g ON g.ride_id = r.id, q$a$,
      $a$FROM q JOIN public.rides r ON true CROSS JOIN LATERAL (SELECT l.route_line, l.is_provisional FROM public.ride_route_geometry l WHERE l.ride_id = r.id AND l.route_line OPERATOR(extensions.&&) extensions._st_expand(q.a::extensions.geography, q.radius) AND l.route_line OPERATOR(extensions.&&) extensions._st_expand(q.b::extensions.geography, q.radius) OFFSET 0) g$a$),
    -- Whether this member may search is one question, not one for each ride.
    ('public.get_matching_rides(double precision,double precision,double precision,double precision,timestamp with time zone,integer,integer,integer,integer)', 'WHERE private.ride_access_allowed()', 'WHERE (SELECT private.ride_access_allowed())'),
    ('public.get_nearby_rides(double precision,double precision,integer)', 'WHERE private.ride_access_allowed()', 'WHERE (SELECT private.ride_access_allowed())'),
    -- The papers of a driver are looked at only for rides that fit, so the rides are collected first.
    ('public.get_matching_rides(double precision,double precision,double precision,double precision,timestamp with time zone,integer,integer,integer,integer)', '), near AS (', '), near AS MATERIALIZED ('),
    ('public.get_nearby_rides(double precision,double precision,integer)', 'WITH near AS (', 'WITH near AS MATERIALIZED ('),
    ('public.get_nearby_rides(double precision,double precision,integer)', 'FROM near n JOIN', 'FROM (SELECT * FROM near ORDER BY departure_at, id OFFSET 0) n JOIN'),
    -- One look at the papers of the driver in place of two
    ('private.ride_driver_ready(uuid,uuid,date)',
      $a$AND private.ride_member_ready(p_user_id, p_on)
    AND private.ride_missing(p_user_id, p_on, ARRAY['driver', 'vehicle'], p_vehicle_id) = '{}'$a$,
      $a$AND EXISTS (SELECT 1 FROM public.ride_members m JOIN auth.users u ON u.id = m.user_id WHERE m.user_id = p_user_id AND m.membership_status = 'active' AND u.email_confirmed_at IS NOT NULL)
    AND private.ride_missing(p_user_id, p_on, ARRAY['member', 'driver', 'vehicle'], p_vehicle_id) = '{}'$a$)
  ) AS v(fn, was, becomes) LOOP
    v_old := replace(pg_get_functiondef(c.fn::regprocedure), E'\r', '');
    IF (length(v_old) - length(replace(v_old, c.was, ''))) / length(c.was) <> 1 THEN RAISE EXCEPTION 'Unexpected text in %', c.fn; END IF;
    v_new := replace(v_old, c.was, c.becomes);
    EXECUTE v_new;
  END LOOP;
END $do$;

-- 4. Small questions asked for every driver in a list (may this person drive, what is still missing, who is this).
-- As "sql" functions Postgres made a new plan at every call, which took far longer than the answer. "plpgsql" keeps the plan. The questions are the same.
DO $do$
DECLARE f TEXT; v_old TEXT; v_new TEXT; v_set BOOLEAN;
BEGIN
  FOREACH f IN ARRAY ARRAY['private.ride_checks(uuid,date,uuid)', 'private.ride_missing(uuid,date,text[],uuid,text)', 'private.ride_member_ready(uuid,date)', 'private.ride_student_ready(uuid)',
    'private.ride_driver_ready(uuid,uuid,date)', 'private.ride_public_person(uuid)', 'private.ride_free_seats(uuid,double precision,double precision)', 'private.ride_unpaid(uuid,integer)',
    'private.in_ride_community(uuid,uuid)', 'private.ride_open_to(text,uuid,uuid)', 'private.ride_price_visible(text,integer,uuid)', 'private.ride_type_open(text)', 'private.ride_blocked(uuid,uuid)', 'private.ride_access_allowed()',
    'private.ride_bookings_of(uuid,boolean,boolean)'] LOOP
    v_old := replace(pg_get_functiondef(f::regprocedure), E'\r', '');
    SELECT p.proretset INTO v_set FROM pg_proc p WHERE p.oid = f::regprocedure;
    IF v_old !~ E'\n LANGUAGE sql\n' OR v_old !~ ';\s*\$function\$\s*$' THEN RAISE EXCEPTION 'Unexpected text in %', f; END IF;
    v_new := replace(v_old, E'\n LANGUAGE sql\n', E'\n LANGUAGE plpgsql\n');
    v_new := replace(v_new, 'AS $function$', E'AS $function$\n#variable_conflict use_column\nBEGIN\n  RETURN ' || CASE WHEN v_set THEN 'QUERY' ELSE '(' END);
    v_new := regexp_replace(v_new, ';\s*\$function\$\s*$', CASE WHEN v_set THEN '' ELSE ')' END || E';\nEND;\n$function$');
    EXECUTE v_new;
  END LOOP;
END $do$;
ALTER FUNCTION private.ride_driver_ready(UUID, UUID, DATE) COST 5000;
ALTER FUNCTION private.ride_free_seats(UUID, DOUBLE PRECISION, DOUBLE PRECISION) COST 500;
