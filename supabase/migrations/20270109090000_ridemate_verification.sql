-- RideMate verification: every requirement of a member, student, driver and vehicle is checked on its own.
-- One function (private.ride_checks) decides what is approved on a given day. Member approval, vehicle approval,
-- publishing, matching and booking all ask it, so a button or a late job can never let someone through.

-- 1. New facts -------------------------------------------------------------------------------------------------
ALTER TABLE public.ride_members
  ADD COLUMN legal_name TEXT CHECK (length(legal_name) BETWEEN 3 AND 120),
  ADD COLUMN city TEXT CHECK (length(city) BETWEEN 2 AND 80),
  ADD COLUMN state TEXT CHECK (length(state) BETWEEN 2 AND 60),
  ADD COLUMN member_category TEXT CHECK (member_category IN ('college_student', 'working_professional', 'self_employed', 'other')),
  ADD COLUMN safety_accepted_at TIMESTAMPTZ,
  ADD COLUMN driver_guidelines_accepted_at TIMESTAMPTZ,
  ADD COLUMN verified_phone TEXT; -- the number that was checked; a new number must be checked again

CREATE TABLE public.ride_student_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_name TEXT NOT NULL CHECK (length(college_name) BETWEEN 3 AND 160),
  roll_number TEXT NOT NULL CHECK (length(roll_number) BETWEEN 2 AND 40),
  course TEXT NOT NULL CHECK (length(course) BETWEEN 2 AND 100),
  academic_year INTEGER NOT NULL CHECK (academic_year BETWEEN 1 AND 7),
  graduation_year INTEGER NOT NULL CHECK (graduation_year BETWEEN 2020 AND 2100),
  college_email TEXT CHECK (college_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(college_email) <= 160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.ride_student_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_student_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ride_student_profiles TO authenticated;
CREATE POLICY ride_student_profiles_select ON public.ride_student_profiles FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_ride_reviewer());

ALTER TABLE public.ride_vehicles
  ADD COLUMN manufacturing_year INTEGER CHECK (manufacturing_year BETWEEN 1980 AND 2100),
  ADD COLUMN has_ac BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN boot_space TEXT NOT NULL DEFAULT 'none' CHECK (boot_space IN ('none', 'small', 'medium', 'large')),
  ADD COLUMN photo_code TEXT,
  ADD COLUMN photo_code_expires_at TIMESTAMPTZ,
  DROP CONSTRAINT ride_vehicles_verification_status_check,
  ADD CONSTRAINT ride_vehicles_verification_status_check CHECK (verification_status IN ('pending', 'under_review', 'approved', 'rejected', 'resubmission_required', 'suspended')),
  DROP CONSTRAINT ride_vehicles_registration_number_key;
-- A plate can be in use once. A removed vehicle no longer blocks its plate.
CREATE UNIQUE INDEX ride_vehicles_registration_in_use ON public.ride_vehicles (registration_number) WHERE is_active;

ALTER TABLE public.ride_documents
  ADD COLUMN side TEXT,
  ADD COLUMN doc_type TEXT CHECK (doc_type IN ('aadhaar_masked', 'driving_licence', 'voter_id', 'passport', 'other_government')),
  ADD COLUMN doc_number TEXT CHECK (length(doc_number) BETWEEN 5 AND 24),
  ADD COLUMN licence_classes TEXT[] CHECK (licence_classes <@ ARRAY['MCWOG', 'MCWG', 'LMV']),
  ADD COLUMN content_hash TEXT,
  ADD COLUMN challenge_code TEXT,
  ADD COLUMN assigned_to UUID REFERENCES auth.users(id),
  ADD COLUMN file_deleted_at TIMESTAMPTZ,
  -- Aadhaar numbers are never stored.
  ADD CONSTRAINT ride_documents_no_identity_number CHECK (doc_category <> 'identity_age' OR doc_number IS NULL),
  ADD CONSTRAINT ride_documents_side_check CHECK (side IS NULL OR (doc_category = 'vehicle_photo' AND side IN ('front', 'rear', 'side', 'interior', 'extra')) OR (doc_category = 'driving_licence' AND side IN ('front', 'back'))),
  DROP CONSTRAINT ride_documents_doc_category_check,
  ADD CONSTRAINT ride_documents_doc_category_check CHECK (doc_category IN ('identity_age', 'profile_photo', 'college_id', 'driving_licence', 'rc', 'insurance', 'pollution', 'vehicle_photo', 'additional')),
  DROP CONSTRAINT ride_documents_status_check,
  ADD CONSTRAINT ride_documents_status_check CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'resubmission_required', 'expired', 'suspended', 'replaced'));
CREATE INDEX ride_documents_owner_item ON public.ride_documents (owner_id, doc_category, created_at DESC);
CREATE INDEX ride_documents_vehicle_item ON public.ride_documents (vehicle_id, doc_category) WHERE vehicle_id IS NOT NULL;
CREATE INDEX ride_documents_queue ON public.ride_documents (status, created_at) WHERE status <> 'replaced';
CREATE INDEX ride_documents_hash ON public.ride_documents (content_hash) WHERE content_hash IS NOT NULL;

-- What a reviewer asked for in addition: another paper, a fresh photo.
CREATE TABLE public.ride_document_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vehicle_id UUID REFERENCES public.ride_vehicles(id) ON DELETE CASCADE,
  doc_category TEXT NOT NULL,
  side TEXT,
  instructions TEXT NOT NULL CHECK (length(instructions) BETWEEN 5 AND 500),
  needs_code BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX ride_document_requests_owner ON public.ride_document_requests (owner_id) WHERE status = 'open';
CREATE UNIQUE INDEX ride_document_requests_once ON public.ride_document_requests (owner_id, coalesce(vehicle_id, owner_id), doc_category, coalesce(side, '')) WHERE status = 'open';

-- Two people entered the same plate. A reviewer finds out who may use the vehicle.
CREATE TABLE public.ride_registration_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number TEXT NOT NULL,
  vehicle_id UUID NOT NULL REFERENCES public.ride_vehicles(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'released')),
  note TEXT,
  handled_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX ride_registration_conflicts_once ON public.ride_registration_conflicts (vehicle_id, claimant_id) WHERE status = 'open';
ALTER TABLE public.ride_document_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_registration_conflicts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_document_requests, public.ride_registration_conflicts FROM PUBLIC, anon, authenticated;

ALTER TABLE public.rides ADD COLUMN needs_review BOOLEAN NOT NULL DEFAULT false, ADD COLUMN review_note TEXT;
CREATE INDEX rides_needs_review ON public.rides (departure_at) WHERE needs_review;
ALTER TABLE public.ride_feature_flags ADD COLUMN expiry_reminder_days INTEGER[] NOT NULL DEFAULT '{30,15,7,1}';

ALTER TABLE public.ride_notifications ADD COLUMN link TEXT CHECK (link ~ '^/[A-Za-z0-9/_?=&#-]*$'), ADD COLUMN dedupe_key TEXT;
CREATE UNIQUE INDEX ride_notifications_once ON public.ride_notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
-- A member may mark a notice as read and change nothing else.
REVOKE UPDATE ON public.ride_notifications FROM authenticated;
GRANT UPDATE (is_read) ON public.ride_notifications TO authenticated;

-- 2. History that nobody can rewrite ---------------------------------------------------------------------------
ALTER TABLE public.ride_verification_audit
  ALTER COLUMN actor_id DROP NOT NULL, -- empty: the system did it, for example on expiry
  ADD COLUMN item TEXT, ADD COLUMN previous_status TEXT, ADD COLUMN new_status TEXT;
CREATE INDEX IF NOT EXISTS ride_verification_audit_target ON public.ride_verification_audit (target_user_id, created_at DESC);
CREATE FUNCTION private.keep_ride_audit() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'AUDIT_LOCKED: History cannot be changed' USING ERRCODE = 'P0001'; END; $$;
CREATE TRIGGER ride_verification_audit_locked BEFORE UPDATE OR DELETE ON public.ride_verification_audit FOR EACH ROW EXECUTE FUNCTION private.keep_ride_audit();
CREATE TRIGGER ride_admin_audit_locked BEFORE UPDATE OR DELETE ON public.ride_admin_audit FOR EACH ROW EXECUTE FUNCTION private.keep_ride_audit();

CREATE FUNCTION private.ride_audit(p_target UUID, p_action TEXT, p_table TEXT, p_id UUID, p_item TEXT, p_old TEXT, p_new TEXT, p_reason TEXT) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, item, previous_status, new_status, reason)
  VALUES (auth.uid(), p_target, p_action, p_table, p_id, p_item, p_old, p_new, nullif(trim(p_reason), ''));
$$;

-- An administrator without the reviewer right no longer sees birth dates, roll numbers, plates or decisions.
DROP POLICY ride_members_select ON public.ride_members;
CREATE POLICY ride_members_select ON public.ride_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_ride_reviewer());
DROP POLICY ride_vehicles_select ON public.ride_vehicles;
CREATE POLICY ride_vehicles_select ON public.ride_vehicles FOR SELECT TO authenticated USING (owner_id = auth.uid() OR private.is_ride_reviewer());
DROP POLICY ride_college_verif_select ON public.ride_college_verifications;
CREATE POLICY ride_college_verif_select ON public.ride_college_verifications FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_ride_reviewer());
DROP POLICY ride_audit_admin_select ON public.ride_verification_audit;
CREATE POLICY ride_audit_reviewer_select ON public.ride_verification_audit FOR SELECT TO authenticated USING (private.is_ride_reviewer());
DROP POLICY ride_req_select ON public.ride_passenger_requests;
CREATE POLICY ride_req_select ON public.ride_passenger_requests FOR SELECT TO authenticated USING (passenger_id = auth.uid() OR private.is_ride_reviewer());
DROP POLICY rides_select ON public.rides;
CREATE POLICY rides_select ON public.rides FOR SELECT TO authenticated USING (rider_id = auth.uid() OR private.is_ride_reviewer());

-- 3. Notices with a link, never twice for the same thing --------------------------------------------------------
DROP FUNCTION private.ride_notify(UUID, TEXT, TEXT, TEXT);
CREATE FUNCTION private.ride_notify(p_user_id UUID, p_event TEXT, p_title TEXT, p_body TEXT, p_link TEXT DEFAULT NULL, p_key TEXT DEFAULT NULL) RETURNS BOOLEAN -- false: already sent
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH sent AS (
    INSERT INTO public.ride_notifications (user_id, event_type, title, body, link, dedupe_key) VALUES (p_user_id, p_event, p_title, p_body, p_link, p_key)
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM sent);
$$;

CREATE FUNCTION private.ist_today() RETURNS DATE LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;

CREATE FUNCTION private.ride_item_name(p_item TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_item WHEN 'profile' THEN 'personal details' WHEN 'identity' THEN 'identity proof' WHEN 'identity_age' THEN 'identity proof' WHEN 'profile_photo' THEN 'profile photo'
    WHEN 'phone' THEN 'phone number' WHEN 'membership' THEN 'membership' WHEN 'student_details' THEN 'college details' WHEN 'college_id' THEN 'college ID'
    WHEN 'driving_licence' THEN 'driving licence' WHEN 'driver_guidelines' THEN 'driver safety rules' WHEN 'details' THEN 'vehicle details' WHEN 'vehicle_photo' THEN 'vehicle photo'
    WHEN 'photo_front' THEN 'front photo' WHEN 'photo_rear' THEN 'rear photo' WHEN 'photo_side' THEN 'side photo'
    WHEN 'rc' THEN 'registration certificate' WHEN 'insurance' THEN 'insurance' WHEN 'pollution' THEN 'pollution certificate' ELSE 'document' END;
$$;

-- 4. The one place that decides ---------------------------------------------------------------------------------
-- MCWOG: without gear. MCWG: any two-wheeler. LMV: cars. A reviewer confirms the classes on the licence.
CREATE FUNCTION private.ride_licence_fits(p_classes TEXT[], p_type TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(CASE WHEN p_type = 'motorcycle' THEN 'MCWG' = ANY (p_classes)
    WHEN p_type IN ('scooter', 'electric_scooter', 'electric_motorcycle') THEN p_classes && ARRAY['MCWOG', 'MCWG'] ELSE 'LMV' = ANY (p_classes) END, false);
$$;

-- NULL while no licence is approved, so nobody reads "does not fit" before there is a licence.
CREATE FUNCTION private.ride_licence_covers(p_user UUID, p_type TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT bool_or(private.ride_licence_fits(d.licence_classes, p_type)) FROM public.ride_documents d
  WHERE d.owner_id = p_user AND d.doc_category = 'driving_licence' AND coalesce(d.side, 'front') = 'front' AND d.status = 'approved';
$$;

-- Every requirement of one person on one day. status: not_submitted, pending, under_review, approved, rejected,
-- resubmission_required, expired, suspended. A renewal that waits does not cancel the approved copy, and never counts before its own approval.
CREATE FUNCTION private.ride_checks(p_user UUID, p_on DATE, p_vehicle UUID DEFAULT NULL)
RETURNS TABLE (scope TEXT, vehicle_id UUID, item TEXT, required BOOLEAN, status TEXT, reason TEXT, expires_at DATE, document_id UUID, sent_at TIMESTAMPTZ, renewal TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH m AS (
    SELECT rm.*, p.phone FROM public.ride_members rm JOIN public.profiles p ON p.id = rm.user_id WHERE rm.user_id = p_user
  ), v AS (
    SELECT * FROM public.ride_vehicles x WHERE x.owner_id = p_user AND x.is_active AND (p_vehicle IS NULL OR x.id = p_vehicle)
  ), papers (scope, vehicle_id, item, category, side, required) AS (
    SELECT 'member', NULL::uuid, 'identity', 'identity_age', NULL, true FROM m
    UNION ALL SELECT 'member', NULL, 'profile_photo', 'profile_photo', NULL, true FROM m
    UNION ALL SELECT 'student', NULL, 'college_id', 'college_id', NULL, true FROM m WHERE m.member_category = 'college_student'
    UNION ALL SELECT 'driver', NULL, 'driving_licence', 'driving_licence', 'front', true FROM m
    UNION ALL SELECT 'vehicle', v.id, 'rc', 'rc', NULL, true FROM v
    UNION ALL SELECT 'vehicle', v.id, 'insurance', 'insurance', NULL, true FROM v
    -- Electric vehicles need no pollution certificate, and a new vehicle needs none in its first year.
    UNION ALL SELECT 'vehicle', v.id, 'pollution', 'pollution', NULL, NOT (v.fuel_type ILIKE 'electric%' OR v.vehicle_type LIKE 'electric%' OR coalesce(v.manufacturing_year, 0) >= extract(year FROM p_on) - 1) FROM v
    UNION ALL SELECT 'vehicle', v.id, 'photo_' || s, 'vehicle_photo', s, true FROM v, unnest(ARRAY['front', 'rear', 'side']) s
  )
  SELECT 'member', NULL::uuid, 'profile', true, CASE WHEN m.legal_name IS NOT NULL AND m.date_of_birth <= (p_on - interval '18 years')::date AND m.city IS NOT NULL AND m.state IS NOT NULL
      AND m.member_category IS NOT NULL AND m.safety_accepted_at IS NOT NULL THEN 'approved' ELSE 'not_submitted' END, NULL, NULL::date, NULL::uuid, m.updated_at, NULL FROM m
  UNION ALL SELECT 'member', NULL, 'phone', true, CASE WHEN nullif(trim(m.phone), '') IS NULL THEN 'not_submitted' WHEN m.phone_verified_at IS NOT NULL AND m.verified_phone = m.phone THEN 'approved' ELSE 'pending' END, NULL, NULL, NULL, m.phone_verified_at, NULL FROM m
  UNION ALL SELECT 'member', NULL, 'membership', true, CASE m.membership_status WHEN 'active' THEN 'approved' WHEN 'deactivated' THEN 'suspended' ELSE m.membership_status END, m.suspension_reason, NULL, NULL, m.updated_at, NULL FROM m
  UNION ALL SELECT 'student', NULL, 'student_details', true, CASE WHEN s.user_id IS NULL THEN 'not_submitted' ELSE 'approved' END, NULL, NULL, NULL, s.updated_at, NULL
    FROM m LEFT JOIN public.ride_student_profiles s ON s.user_id = m.user_id WHERE m.member_category = 'college_student'
  UNION ALL SELECT 'driver', NULL, 'driver_guidelines', true, CASE WHEN m.driver_guidelines_accepted_at IS NULL THEN 'not_submitted' ELSE 'approved' END, NULL, NULL, NULL, m.driver_guidelines_accepted_at, NULL FROM m
  UNION ALL SELECT 'vehicle', v.id, 'details', true, CASE WHEN v.manufacturing_year IS NULL AND v.verification_status <> 'suspended' THEN 'not_submitted' ELSE v.verification_status END, v.rejection_reason, NULL, NULL, v.updated_at, NULL FROM v
  UNION ALL SELECT p.scope, p.vehicle_id, p.item, p.required,
      CASE WHEN d.id IS NULL THEN 'not_submitted' WHEN d.status = 'approved' AND d.expires_at < p_on THEN 'expired' ELSE d.status END,
      d.rejection_reason, d.expires_at, d.id, d.created_at, n.status
    FROM papers p
    LEFT JOIN LATERAL (
      SELECT x.* FROM public.ride_documents x
      WHERE x.owner_id = p_user AND x.doc_category = p.category AND x.vehicle_id IS NOT DISTINCT FROM p.vehicle_id AND (p.side IS NULL OR coalesce(x.side, 'front') = p.side) AND x.status <> 'replaced'
      ORDER BY (x.status = 'approved' AND (x.expires_at IS NULL OR x.expires_at >= p_on)) DESC, x.created_at DESC LIMIT 1
    ) d ON true
    LEFT JOIN LATERAL (
      SELECT x.status FROM public.ride_documents x
      WHERE x.owner_id = p_user AND x.doc_category = p.category AND x.vehicle_id IS NOT DISTINCT FROM p.vehicle_id AND (p.side IS NULL OR coalesce(x.side, 'front') = p.side)
        AND x.created_at > d.created_at AND x.status NOT IN ('replaced', 'expired') ORDER BY x.created_at DESC LIMIT 1
    ) n ON d.status = 'approved';
$$;

CREATE FUNCTION private.ride_missing(p_user UUID, p_on DATE, p_scopes TEXT[], p_vehicle UUID DEFAULT NULL, p_skip TEXT DEFAULT '') RETURNS TEXT[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(c.item ORDER BY c.scope, c.item), '{}') FROM private.ride_checks(p_user, p_on, p_vehicle) c
  WHERE c.scope = ANY (p_scopes) AND c.required AND c.status <> 'approved' AND c.item <> p_skip;
$$;

CREATE FUNCTION private.ride_member_ready(p_user UUID, p_on DATE DEFAULT private.ist_today()) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_members m JOIN auth.users u ON u.id = m.user_id WHERE m.user_id = p_user AND m.membership_status = 'active' AND u.email_confirmed_at IS NOT NULL)
    AND private.ride_missing(p_user, p_on, ARRAY['member']) = '{}';
$$;
CREATE FUNCTION private.ride_student_ready(p_user UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = p_user AND member_category = 'college_student' AND membership_status = 'active')
    AND private.ride_missing(p_user, private.ist_today(), ARRAY['student']) = '{}';
$$;

CREATE OR REPLACE FUNCTION private.ride_driver_ready(p_user_id UUID, p_vehicle_id UUID, p_on DATE) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.id = p_vehicle_id AND v.owner_id = p_user_id AND v.is_active AND v.verification_status = 'approved'
      AND EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.owner_id = p_user_id AND d.doc_category = 'driving_licence' AND coalesce(d.side, 'front') = 'front' AND d.status = 'approved'
        AND d.expires_at >= p_on AND private.ride_licence_fits(d.licence_classes, v.vehicle_type))
      -- The date on the certificate is how long the vehicle is registered.
      AND EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.vehicle_id = v.id AND d.doc_category = 'rc' AND d.status = 'approved' AND d.expires_at >= p_on))
    AND private.ride_member_ready(p_user_id, p_on)
    AND private.ride_missing(p_user_id, p_on, ARRAY['driver', 'vehicle'], p_vehicle_id) = '{}';
$$;

CREATE OR REPLACE FUNCTION public.get_ride_eligibility() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_on DATE := private.ist_today();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('passenger_eligible', private.ride_member_ready(v_uid),
    'driver_eligible', EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = v_uid AND v.is_active AND private.ride_driver_ready(v_uid, v.id, v_on)),
    'student_verified', private.ride_student_ready(v_uid),
    'college_verified', EXISTS (SELECT 1 FROM public.ride_college_verifications c WHERE c.user_id = v_uid AND c.status = 'approved' AND (c.expires_at IS NULL OR c.expires_at > now())),
    'missing', to_jsonb(private.ride_missing(v_uid, v_on, ARRAY['member'])),
    'membership_status', (SELECT m.membership_status FROM public.ride_members m WHERE m.user_id = v_uid));
END;
$$;

CREATE OR REPLACE FUNCTION private.ride_public_person(p_user_id UUID) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH visible AS (
    SELECT rv.rating FROM public.ride_reviews rv
    WHERE rv.reviewee_id = p_user_id AND NOT rv.is_hidden
      AND (rv.created_at < now() - interval '7 days'
        OR EXISTS (SELECT 1 FROM public.ride_reviews o WHERE o.booking_id = rv.booking_id AND o.reviewer_id = p_user_id))
  )
  SELECT jsonb_build_object(
    'name', split_part(trim(m.display_name), ' ', 1),
    'verified', private.ride_member_ready(p_user_id),
    'student', private.ride_student_ready(p_user_id),
    'rating', (SELECT round(avg(rating), 1) FROM visible),
    'review_count', (SELECT count(*) FROM visible),
    'completed_rides', (
      SELECT count(*) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
      WHERE b.status = 'COMPLETED' AND p_user_id IN (b.passenger_id, r.rider_id)
    )
  ) FROM public.ride_members m WHERE m.user_id = p_user_id;
$$;

-- Rides that are already published stay. When the driver's papers no longer cover one, it is marked for a reviewer and the driver is told.
CREATE FUNCTION private.recheck_driver_rides(p_user UUID) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r RECORD; v_ok BOOLEAN; v_count INTEGER := 0;
BEGIN
  FOR v_r IN SELECT r.id, r.ride_reference, r.vehicle_id, r.departure_at, r.needs_review FROM public.rides r
    WHERE r.rider_id = p_user AND r.status IN ('PUBLISHED', 'FULL') AND r.departure_at > now() ORDER BY r.id FOR UPDATE LOOP
    v_ok := private.ride_driver_ready(p_user, v_r.vehicle_id, (v_r.departure_at AT TIME ZONE 'Asia/Kolkata')::date);
    CONTINUE WHEN v_ok = NOT v_r.needs_review;
    UPDATE public.rides SET needs_review = NOT v_ok, review_note = CASE WHEN v_ok THEN NULL ELSE 'The driver or vehicle papers no longer cover this date.' END, updated_at = now() WHERE id = v_r.id;
    IF NOT v_ok THEN
      v_count := v_count + 1;
      PERFORM private.ride_notify(p_user, 'RIDE_NEEDS_PAPERS', 'Your ride needs valid papers', 'Ride ' || v_r.ride_reference || ' cannot start until your papers are approved again. Passengers keep their seats for now.', '/customer/ridemate/verification');
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;

-- 5. Member details ----------------------------------------------------------------------------------------------
CREATE FUNCTION private.save_ride_details(p_uid UUID, p JSONB) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_m public.ride_members%ROWTYPE; v_s public.ride_student_profiles%ROWTYPE; v_n public.ride_student_profiles%ROWTYPE;
  v_name TEXT := regexp_replace(trim(coalesce(p->>'legal_name', '')), '\s+', ' ', 'g'); v_dob DATE; v_state TEXT := trim(coalesce(p->>'state', '')); v_year INTEGER := extract(year FROM private.ist_today());
BEGIN
  SELECT * INTO v_m FROM public.ride_members WHERE user_id = p_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Join RideMate first' USING ERRCODE = 'P0001'; END IF;
  IF v_m.membership_status IN ('suspended', 'deactivated') THEN RAISE EXCEPTION 'FORBIDDEN: This membership is not open' USING ERRCODE = 'P0001'; END IF;
  IF v_name !~ '^[[:alpha:]][[:alpha:] .''-]{2,119}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter your full name as it is on your ID' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(p->>'date_of_birth', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter your date of birth' USING ERRCODE = 'P0001'; END IF;
  BEGIN v_dob := (p->>'date_of_birth')::date; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter a real date of birth' USING ERRCODE = 'P0001'; END;
  IF v_dob < date '1920-01-01' OR v_dob > private.ist_today() THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter a real date of birth' USING ERRCODE = 'P0001'; END IF;
  IF v_dob > (private.ist_today() - interval '18 years')::date THEN RAISE EXCEPTION 'UNDER_AGE: RideMate is only for people who are 18 or older' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p->>'city', ''))) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter your city' USING ERRCODE = 'P0001'; END IF;
  IF length(v_state) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose your state' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(p->>'member_category', '') NOT IN ('college_student', 'working_professional', 'self_employed', 'other') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose what you do' USING ERRCODE = 'P0001'; END IF;
  IF v_m.safety_accepted_at IS NULL AND (p->>'accept_safety')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'VALIDATION_ERROR: Please accept the safety rules' USING ERRCODE = 'P0001'; END IF;
  -- The name other members see must be the person on the ID.
  IF position(lower(split_part(trim(v_m.display_name), ' ', 1)) IN lower(v_name)) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: The name other members see must be part of your full name' USING ERRCODE = 'P0001';
  END IF;
  IF p->>'member_category' = 'college_student' THEN
    v_n.college_name := regexp_replace(trim(coalesce(p->>'college_name', '')), '\s+', ' ', 'g'); v_n.roll_number := upper(trim(coalesce(p->>'roll_number', ''))); v_n.course := trim(coalesce(p->>'course', ''));
    v_n.college_email := lower(nullif(trim(coalesce(p->>'college_email', '')), ''));
    IF length(v_n.college_name) NOT BETWEEN 3 AND 160 OR length(v_n.roll_number) NOT BETWEEN 2 AND 40 OR length(v_n.course) NOT BETWEEN 2 AND 100 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Fill in your college, roll number and course' USING ERRCODE = 'P0001';
    END IF;
    IF coalesce(p->>'academic_year', '') !~ '^[1-7]$' OR coalesce(p->>'graduation_year', '') !~ '^\d{4}$' OR (p->>'graduation_year')::integer NOT BETWEEN v_year AND v_year + 8 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Check your year of study and the year you finish' USING ERRCODE = 'P0001';
    END IF;
    IF v_n.college_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check your college e-mail' USING ERRCODE = 'P0001'; END IF;
    SELECT * INTO v_s FROM public.ride_student_profiles WHERE user_id = p_uid;
    INSERT INTO public.ride_student_profiles (user_id, college_name, roll_number, course, academic_year, graduation_year, college_email)
    VALUES (p_uid, v_n.college_name, v_n.roll_number, v_n.course, (p->>'academic_year')::integer, (p->>'graduation_year')::integer, v_n.college_email)
    ON CONFLICT (user_id) DO UPDATE SET college_name = EXCLUDED.college_name, roll_number = EXCLUDED.roll_number, course = EXCLUDED.course, academic_year = EXCLUDED.academic_year,
      graduation_year = EXCLUDED.graduation_year, college_email = EXCLUDED.college_email, updated_at = now();
    -- Another college or roll number is another student: the ID card is checked again.
    IF v_s.user_id IS NOT NULL AND (v_s.college_name, v_s.roll_number) IS DISTINCT FROM (v_n.college_name, v_n.roll_number) THEN
      PERFORM private.ride_audit(p_uid, 'CHANGE_COLLEGE', 'ride_documents', d.id, 'college_id', d.status, 'pending', 'College details changed') FROM public.ride_documents d WHERE d.owner_id = p_uid AND d.doc_category = 'college_id' AND d.status = 'approved';
      UPDATE public.ride_documents SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL WHERE owner_id = p_uid AND doc_category = 'college_id' AND status = 'approved';
    END IF;
  END IF;
  UPDATE public.ride_members SET legal_name = v_name, date_of_birth = v_dob, city = trim(p->>'city'), state = v_state, member_category = p->>'member_category',
    safety_accepted_at = coalesce(safety_accepted_at, now()), updated_at = now() WHERE user_id = p_uid;
  -- Another name or birth date is no longer what the reviewer compared with the ID.
  IF v_m.legal_name IS NOT NULL AND (v_m.legal_name, v_m.date_of_birth) IS DISTINCT FROM (v_name, v_dob) AND v_m.identity_verification_status = 'approved' THEN
    UPDATE public.ride_documents SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL WHERE owner_id = p_uid AND doc_category = 'identity_age' AND status = 'approved';
    UPDATE public.ride_members SET identity_verification_status = 'pending', adult_verified_at = NULL, membership_status = 'pending' WHERE user_id = p_uid;
    PERFORM private.ride_audit(p_uid, 'CHANGE_IDENTITY', 'ride_members', p_uid, 'identity', 'approved', 'pending', 'Name or birth date changed');
    PERFORM private.recheck_driver_rides(p_uid);
  END IF;
END;
$$;

DROP FUNCTION public.register_ride_member(TEXT, TEXT, BOOLEAN, BOOLEAN);
CREATE FUNCTION public.register_ride_member(p_display_name TEXT, p_terms_version TEXT, p_accept_terms BOOLEAN, p_accept_privacy BOOLEAN, p_details JSONB DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('membership');
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Authentication required' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_uid AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'FORBIDDEN_UNVERIFIED_EMAIL: Verified email required' USING ERRCODE = 'P0001'; END IF;
  IF p_accept_terms IS DISTINCT FROM true OR p_accept_privacy IS DISTINCT FROM true THEN RAISE EXCEPTION 'VALIDATION_ERROR: Terms and privacy consent required' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_display_name, ''))) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Valid display name required' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_members (user_id, display_name, terms_accepted_at, terms_version, privacy_consent_at)
  VALUES (v_uid, trim(p_display_name), now(), trim(p_terms_version), now()) RETURNING id INTO v_id;
  IF p_details IS NOT NULL THEN PERFORM private.save_ride_details(v_uid, p_details); END IF;
  PERFORM private.ride_notify(v_uid, 'MEMBERSHIP_SUBMITTED', 'Welcome to RideMate', 'Your details are saved. Next, upload your photo and your identity proof.', '/customer/ridemate/verification');
  RETURN jsonb_build_object('member_id', v_id, 'membership_status', 'pending');
END;
$$;

DROP FUNCTION public.update_ride_profile(TEXT, TEXT);
CREATE FUNCTION public.update_ride_profile(p_display_name TEXT, p_details JSONB DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_legal TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_display_name, ''))) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Valid display name required' USING ERRCODE = 'P0001'; END IF;
  SELECT coalesce(p_details->>'legal_name', legal_name) INTO v_legal FROM public.ride_members WHERE user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF position(lower(split_part(trim(p_display_name), ' ', 1)) IN lower(v_legal)) = 0 THEN RAISE EXCEPTION 'VALIDATION_ERROR: The name other members see must be part of your full name' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET display_name = trim(p_display_name), updated_at = now() WHERE user_id = v_uid;
  IF p_details IS NOT NULL THEN PERFORM private.save_ride_details(v_uid, p_details); END IF;
  RETURN jsonb_build_object('updated', true);
END;
$$;

CREATE FUNCTION public.accept_ride_driver_rules() RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_members SET driver_guidelines_accepted_at = coalesce(driver_guidelines_accepted_at, now()), updated_at = now() WHERE user_id = auth.uid() AND membership_status IN ('pending', 'active', 'rejected');
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Join RideMate first' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('accepted', true);
END;
$$;

-- 6. Vehicles ----------------------------------------------------------------------------------------------------
-- State series (AP39AB1234), the all-India BH series, vintage plates and temporary plates. Defence and diplomatic vehicles are not private.
CREATE FUNCTION private.ride_plate_ok(p TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT p ~ '^(AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TG|TN|TR|TS|UA|UK|UP|WB)([0-9]{1,2}[A-Z]{0,3}[0-9]{4}|VA[A-Z]{2}[0-9]{4})$'
    OR p ~ '^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$' OR p ~ '^T[0-9]{4}[A-Z]{2}[0-9]{4}[A-Z]{0,2}$';
$$;

CREATE FUNCTION private.check_ride_vehicle(p_type TEXT, p_make TEXT, p_model TEXT, p_plate TEXT, p_colour TEXT, p_year INTEGER) RETURNS VOID LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF length(trim(coalesce(p_make, ''))) NOT BETWEEN 2 AND 40 OR length(trim(coalesce(p_model, ''))) NOT BETWEEN 1 AND 40 OR length(trim(coalesce(p_colour, ''))) NOT BETWEEN 3 AND 30 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Fill in the company, model and colour' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.ride_plate_ok(p_plate) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the number plate. It looks like AP39AB1234 or 22BH1234AA' USING ERRCODE = 'P0001'; END IF;
  IF p_year NOT BETWEEN 1980 AND extract(year FROM private.ist_today()) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the year the vehicle was made' USING ERRCODE = 'P0001'; END IF;
END;
$$;

DROP FUNCTION public.register_ride_vehicle(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER);
CREATE FUNCTION public.register_ride_vehicle(p_vehicle_type TEXT, p_manufacturer TEXT, p_model TEXT, p_registration_number TEXT, p_vehicle_colour TEXT, p_fuel_type TEXT, p_registered_seating_capacity INTEGER, p_details JSONB DEFAULT '{}')
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid(); v_plate TEXT := upper(regexp_replace(coalesce(p_registration_number, ''), '[^A-Za-z0-9]', '', 'g')); v_year INTEGER := nullif(p_details->>'manufacturing_year', '')::integer;
  v_other public.ride_vehicles%ROWTYPE; v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('vehicle');
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Authentication required' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = v_uid AND membership_status IN ('pending', 'active')) THEN RAISE EXCEPTION 'FORBIDDEN: Active or pending RideMate membership required' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.check_ride_vehicle(p_vehicle_type, p_manufacturer, p_model, v_plate, p_vehicle_colour, v_year);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_plate:' || v_plate, 0));
  IF (SELECT count(*) FROM public.ride_vehicles WHERE owner_id = v_uid AND is_active) >= 10 THEN RAISE EXCEPTION 'LIMIT_REACHED: You can keep 10 vehicles' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_other FROM public.ride_vehicles WHERE registration_number = v_plate AND (is_active OR verification_status = 'suspended') ORDER BY is_active DESC LIMIT 1;
  IF FOUND THEN
    IF v_other.owner_id = v_uid AND v_other.is_active THEN RAISE EXCEPTION 'DUPLICATE_VEHICLE: You already added this vehicle' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.ride_registration_conflicts (registration_number, vehicle_id, claimant_id) VALUES (v_plate, v_other.id, v_uid) ON CONFLICT DO NOTHING;
    IF FOUND THEN PERFORM private.tell_ride_reviewers('Same number plate twice', 'Two members entered the same number plate.', '/admin/ridemate?section=conflicts', 'conflict:' || v_other.id || v_uid); END IF;
    RETURN jsonb_build_object('conflict', true, 'message', 'This number plate is already registered. Our team will find out who may use the vehicle and tell you.');
  END IF;
  INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, manufacturing_year, has_ac, boot_space)
  VALUES (v_uid, p_vehicle_type, trim(p_manufacturer), trim(p_model), v_plate, trim(p_vehicle_colour), trim(p_fuel_type), p_registered_seating_capacity, v_year,
    coalesce((p_details->>'has_ac')::boolean, false), CASE WHEN private.is_two_wheeler(p_vehicle_type) THEN 'none' ELSE coalesce(p_details->>'boot_space', 'none') END)
  RETURNING id INTO v_id;
  PERFORM private.ride_audit(v_uid, 'ADD_VEHICLE', 'ride_vehicles', v_id, 'details', NULL, 'pending', NULL);
  RETURN jsonb_build_object('vehicle_id', v_id, 'registration_number', v_plate, 'verification_status', 'pending');
END;
$$;

-- Corrections by the owner. Whatever a reviewer compared has to be compared again.
DROP FUNCTION public.update_ride_vehicle(UUID, TEXT);
CREATE FUNCTION public.update_ride_vehicle(p_vehicle_id UUID, p_details JSONB) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_v public.ride_vehicles%ROWTYPE; v_n public.ride_vehicles%ROWTYPE;
BEGIN
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = auth.uid() AND is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.verification_status = 'suspended' THEN RAISE EXCEPTION 'FORBIDDEN: This vehicle is suspended. Contact us.' USING ERRCODE = 'P0001'; END IF;
  v_n := v_v;
  v_n.manufacturer := trim(coalesce(p_details->>'manufacturer', v_v.manufacturer)); v_n.model := trim(coalesce(p_details->>'model', v_v.model)); v_n.vehicle_colour := trim(coalesce(p_details->>'vehicle_colour', v_v.vehicle_colour));
  v_n.registration_number := upper(regexp_replace(coalesce(p_details->>'registration_number', v_v.registration_number), '[^A-Za-z0-9]', '', 'g')); v_n.fuel_type := trim(coalesce(p_details->>'fuel_type', v_v.fuel_type));
  v_n.manufacturing_year := coalesce((p_details->>'manufacturing_year')::integer, v_v.manufacturing_year); v_n.registered_seating_capacity := coalesce((p_details->>'registered_seating_capacity')::integer, v_v.registered_seating_capacity);
  v_n.has_ac := coalesce((p_details->>'has_ac')::boolean, v_v.has_ac); v_n.boot_space := CASE WHEN private.is_two_wheeler(v_v.vehicle_type) THEN 'none' ELSE coalesce(p_details->>'boot_space', v_v.boot_space) END;
  PERFORM private.check_ride_vehicle(v_v.vehicle_type, v_n.manufacturer, v_n.model, v_n.registration_number, v_n.vehicle_colour, v_n.manufacturing_year);
  IF v_n.registration_number <> v_v.registration_number AND EXISTS (SELECT 1 FROM public.ride_vehicles WHERE registration_number = v_n.registration_number AND id <> p_vehicle_id AND (is_active OR verification_status = 'suspended')) THEN
    RAISE EXCEPTION 'DUPLICATE_VEHICLE: This number plate is already registered. Contact us if it is yours.' USING ERRCODE = 'P0001';
  END IF;
  IF (v_n.manufacturer, v_n.model, v_n.vehicle_colour, v_n.registration_number, v_n.fuel_type, v_n.manufacturing_year, v_n.registered_seating_capacity)
    IS DISTINCT FROM (v_v.manufacturer, v_v.model, v_v.vehicle_colour, v_v.registration_number, v_v.fuel_type, v_v.manufacturing_year, v_v.registered_seating_capacity) THEN
    v_n.verification_status := 'pending';
  END IF;
  UPDATE public.ride_vehicles SET manufacturer = v_n.manufacturer, model = v_n.model, vehicle_colour = v_n.vehicle_colour, registration_number = v_n.registration_number, fuel_type = v_n.fuel_type, manufacturing_year = v_n.manufacturing_year,
    registered_seating_capacity = v_n.registered_seating_capacity, has_ac = v_n.has_ac, boot_space = v_n.boot_space, verification_status = v_n.verification_status, updated_at = now() WHERE id = p_vehicle_id;
  -- Papers and photos of another plate prove nothing about this one.
  IF v_n.registration_number <> v_v.registration_number THEN
    UPDATE public.ride_documents SET status = 'resubmission_required', rejection_reason = 'The number plate was corrected. Send this again for the new number.' WHERE vehicle_id = p_vehicle_id AND status IN ('approved', 'pending', 'under_review');
  END IF;
  IF v_n.verification_status = 'pending' AND v_v.verification_status <> 'pending' OR v_n.registration_number <> v_v.registration_number THEN
    PERFORM private.ride_audit(auth.uid(), 'CORRECT_VEHICLE', 'ride_vehicles', p_vehicle_id, 'details', v_v.verification_status, v_n.verification_status, NULL);
    PERFORM private.recheck_driver_rides(auth.uid());
  END IF;
  RETURN jsonb_build_object('updated', true, 'verification_status', v_n.verification_status);
END;
$$;

-- A vehicle that a published ride depends on cannot disappear from under its passengers.
CREATE OR REPLACE FUNCTION public.deactivate_ride_vehicle(p_vehicle_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.rides WHERE vehicle_id = p_vehicle_id AND rider_id = auth.uid() AND (status = 'IN_PROGRESS' OR (status IN ('PUBLISHED', 'FULL') AND departure_at > now()))) THEN
    RAISE EXCEPTION 'VEHICLE_IN_USE: You have a ride with this vehicle. Finish or cancel the ride first.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_vehicles SET is_active = false, updated_at = now() WHERE id = p_vehicle_id AND owner_id = auth.uid() AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_audit(auth.uid(), 'REMOVE_VEHICLE', 'ride_vehicles', p_vehicle_id, 'details', NULL, 'removed', NULL);
  RETURN jsonb_build_object('is_active', false);
END;
$$;

-- A short code the owner writes down and places next to the vehicle. A reviewer looks for it in the photo.
CREATE FUNCTION public.start_ride_photo_code(p_vehicle_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_code TEXT; v_until TIMESTAMPTZ := now() + interval '30 minutes';
BEGIN
  v_code := 'YS' || lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 10000)::text, 4, '0');
  UPDATE public.ride_vehicles SET photo_code = v_code, photo_code_expires_at = v_until WHERE id = p_vehicle_id AND owner_id = auth.uid() AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('code', v_code, 'expires_at', v_until);
END;
$$;

-- 7. Sending a document ------------------------------------------------------------------------------------------
CREATE FUNCTION private.tell_ride_reviewers(p_title TEXT, p_body TEXT, p_link TEXT, p_key TEXT) RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.ride_notify(r.user_id, 'TO_CHECK', p_title, p_body, p_link, p_key) FROM public.ride_reviewers r WHERE r.is_active AND r.revoked_at IS NULL;
$$;

-- Checks everything that can be known before the file is stored, and returns the cleaned details.
CREATE FUNCTION private.check_ride_upload(p_owner UUID, p JSONB) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cat TEXT := p->>'doc_category'; v_side TEXT := nullif(p->>'side', ''); v_type TEXT := nullif(p->>'doc_type', ''); v_number TEXT := nullif(upper(regexp_replace(coalesce(p->>'doc_number', ''), '[^A-Za-z0-9]', '', 'g')), '');
  v_vehicle UUID := nullif(p->>'vehicle_id', '')::uuid; v_until DATE := nullif(p->>'expires_at', '')::date; v_classes TEXT[]; v_m public.ride_members%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ride_reviewers WHERE is_active AND revoked_at IS NULL) THEN RAISE EXCEPTION 'UPLOAD_PAUSED: Document review is paused' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_m FROM public.ride_members WHERE user_id = p_owner;
  -- A rejected member must be able to send a corrected document; a suspended one must not.
  IF v_m.user_id IS NULL OR v_m.membership_status NOT IN ('active', 'pending', 'rejected') THEN RAISE EXCEPTION 'FORBIDDEN: Membership required' USING ERRCODE = 'P0001'; END IF;
  IF v_cat IS NULL OR v_cat NOT IN ('identity_age', 'profile_photo', 'college_id', 'driving_licence', 'rc', 'insurance', 'pollution', 'vehicle_photo', 'additional') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown document' USING ERRCODE = 'P0001'; END IF;
  IF v_vehicle IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.id = v_vehicle AND v.owner_id = p_owner AND v.is_active AND v.verification_status <> 'suspended') THEN
    RAISE EXCEPTION 'FORBIDDEN: Vehicle unavailable' USING ERRCODE = 'P0001';
  END IF;
  IF (v_vehicle IS NULL) = (v_cat IN ('rc', 'insurance', 'pollution', 'vehicle_photo')) AND v_cat <> 'additional' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose the vehicle this belongs to' USING ERRCODE = 'P0001'; END IF;
  IF v_cat = 'vehicle_photo' AND coalesce(v_side, '') NOT IN ('front', 'rear', 'side', 'interior', 'extra') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say which side the photo shows' USING ERRCODE = 'P0001'; END IF;
  IF v_cat = 'driving_licence' THEN v_side := coalesce(v_side, 'front'); IF v_side NOT IN ('front', 'back') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose front or back' USING ERRCODE = 'P0001'; END IF;
  ELSIF v_cat <> 'vehicle_photo' THEN v_side := NULL; END IF;
  IF v_cat = 'identity_age' THEN
    IF v_type IS NULL OR v_type NOT IN ('aadhaar_masked', 'driving_licence', 'voter_id', 'passport', 'other_government') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose which ID you are sending' USING ERRCODE = 'P0001'; END IF;
    IF v_type = 'aadhaar_masked' AND (p->>'masked')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'VALIDATION_ERROR: Send a masked Aadhaar that shows only the last 4 digits' USING ERRCODE = 'P0001'; END IF;
    IF v_type IN ('passport', 'driving_licence') AND v_until IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the date until which this ID is valid' USING ERRCODE = 'P0001'; END IF;
  ELSE v_type := NULL; END IF;
  IF v_cat = 'college_id' AND NOT EXISTS (SELECT 1 FROM public.ride_student_profiles WHERE user_id = p_owner) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Fill in your college details first' USING ERRCODE = 'P0001'; END IF;
  IF v_cat = 'driving_licence' AND v_side = 'front' THEN
    SELECT array_agg(DISTINCT upper(c)) INTO v_classes FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p->'licence_classes') = 'array' THEN p->'licence_classes' ELSE '[]'::jsonb END) c WHERE upper(c) IN ('MCWOG', 'MCWG', 'LMV');
    IF v_number IS NULL OR v_number !~ '^[A-Z]{2}[A-Z0-9]{7,16}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the licence number. It looks like AP3920110012345' USING ERRCODE = 'P0001'; END IF;
    IF v_classes IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose the vehicle classes on your licence' USING ERRCODE = 'P0001'; END IF;
  ELSE v_number := NULL; END IF;
  IF v_until IS NULL AND (v_cat IN ('rc', 'insurance', 'pollution') OR (v_cat = 'driving_licence' AND v_side = 'front')) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the date until which this is valid' USING ERRCODE = 'P0001'; END IF;
  IF v_cat IN ('profile_photo', 'vehicle_photo') THEN v_until := NULL; END IF;
  IF v_until < private.ist_today() THEN RAISE EXCEPTION 'DOCUMENT_EXPIRED: This document has already expired. Send the current one.' USING ERRCODE = 'P0001'; END IF;
  IF v_until > private.ist_today() + interval '40 years' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Check the date' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ride_documents WHERE owner_id = p_owner AND created_at > now() - interval '1 day') >= 60 THEN RAISE EXCEPTION 'RATE_LIMITED: You sent many files today. Try again tomorrow.' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('doc_category', v_cat, 'side', v_side, 'doc_type', v_type, 'doc_number', v_number, 'licence_classes', to_jsonb(v_classes), 'vehicle_id', v_vehicle, 'expires_at', v_until);
END;
$$;
CREATE FUNCTION public.check_ride_upload(p_details JSONB) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  RETURN private.check_ride_upload(auth.uid(), p_details);
END;
$$;

-- Only the upload function calls this, after it has looked at the real content of the file and stored it privately.
CREATE FUNCTION public.save_ride_upload(p_owner UUID, p_details JSONB, p_path TEXT, p_name TEXT, p_mime TEXT, p_size INTEGER, p_hash TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_d JSONB; v_cat TEXT; v_side TEXT; v_vehicle UUID; v_id UUID; v_old RECORD; v_code TEXT;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_docs:' || p_owner::text, 0));
  v_d := private.check_ride_upload(p_owner, p_details);
  v_cat := v_d->>'doc_category'; v_side := v_d->>'side'; v_vehicle := (v_d->>'vehicle_id')::uuid;
  SELECT d.rejection_reason AS why INTO v_old FROM public.ride_documents d WHERE d.owner_id = p_owner AND d.content_hash = p_hash AND d.vehicle_id IS NOT DISTINCT FROM v_vehicle
    AND (d.status NOT IN ('replaced', 'expired') OR d.rejection_reason IS NOT NULL) LIMIT 1;
  IF FOUND THEN
    IF v_old.why IS NOT NULL THEN RAISE EXCEPTION 'DUPLICATE_FILE: This is the same file that was not approved. Send a corrected one.' USING ERRCODE = 'P0001'; END IF;
    RAISE EXCEPTION 'DUPLICATE_FILE: You already sent this file' USING ERRCODE = 'P0001';
  END IF;
  IF v_cat = 'vehicle_photo' THEN SELECT v.photo_code INTO v_code FROM public.ride_vehicles v WHERE v.id = v_vehicle AND v.photo_code_expires_at > now(); END IF;
  SELECT string_agg(DISTINCT d.status, ',') AS status, count(*) AS n INTO v_old FROM public.ride_documents d
    WHERE d.owner_id = p_owner AND d.doc_category = v_cat AND d.vehicle_id IS NOT DISTINCT FROM v_vehicle AND d.side IS NOT DISTINCT FROM v_side AND d.status IN ('rejected', 'resubmission_required', 'expired', 'suspended');
  INSERT INTO public.ride_documents (owner_id, vehicle_id, doc_category, side, doc_type, doc_number, licence_classes, file_path, file_name, mime_type, file_size, expires_at, content_hash, challenge_code)
  VALUES (p_owner, v_vehicle, v_cat, v_side, v_d->>'doc_type', v_d->>'doc_number', CASE WHEN jsonb_typeof(v_d->'licence_classes') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(v_d->'licence_classes')) END,
    p_path, left(regexp_replace(coalesce(p_name, 'file'), '[^A-Za-z0-9._ -]', '_', 'g'), 120), p_mime, p_size, (v_d->>'expires_at')::date, p_hash, v_code) RETURNING id INTO v_id;
  -- The copy that waited or was refused is history now. Extra photos and papers stay side by side.
  IF v_cat <> 'additional' AND v_side IS DISTINCT FROM 'extra' THEN
    UPDATE public.ride_documents SET status = 'replaced', replaced_by_id = v_id WHERE owner_id = p_owner AND doc_category = v_cat AND vehicle_id IS NOT DISTINCT FROM v_vehicle AND side IS NOT DISTINCT FROM v_side AND id <> v_id AND status NOT IN ('approved', 'replaced');
  END IF;
  UPDATE public.ride_document_requests SET status = 'done', closed_at = now() WHERE owner_id = p_owner AND status = 'open' AND doc_category = v_cat AND vehicle_id IS NOT DISTINCT FROM v_vehicle AND (side IS NULL OR side IS NOT DISTINCT FROM v_side) AND NOT (needs_code AND v_code IS NULL);
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, item, previous_status, new_status)
  VALUES (p_owner, p_owner, CASE WHEN v_old.n > 0 THEN 'RESUBMIT_DOCUMENT' ELSE 'SEND_DOCUMENT' END, 'ride_documents', v_id, coalesce('photo_' || CASE WHEN v_cat = 'vehicle_photo' THEN v_side END, v_cat), coalesce(v_old.status, 'not_submitted'), 'pending');
  PERFORM private.ride_notify(p_owner, 'DOCUMENT_SENT', CASE WHEN v_old.n > 0 THEN 'Corrected document received' ELSE 'Document received' END, 'We received your ' || private.ride_item_name(v_cat) || '. A person from our team checks it.',
    CASE WHEN v_vehicle IS NULL THEN '/customer/ridemate/verification' ELSE '/customer/ridemate/vehicles' END, 'sent:' || v_cat || coalesce(v_vehicle::text, '') || private.ist_today()::text);
  PERFORM private.tell_ride_reviewers(CASE WHEN v_old.n > 0 THEN 'Corrected document to check' ELSE 'New document to check' END, 'A member sent a ' || private.ride_item_name(v_cat) || '.', '/admin/ridemate?member=' || p_owner::text, 'check:' || p_owner::text || private.ist_today()::text || (v_old.n > 0)::text);
  RETURN jsonb_build_object('document_id', v_id, 'status', 'pending', 'challenge_code', v_code);
END;
$$;

-- The file itself opens only through a short link. Every time a reviewer opens one, it is recorded.
CREATE FUNCTION public.open_ride_document(p_document_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_d public.ride_documents%ROWTYPE;
BEGIN
  SELECT * INTO v_d FROM public.ride_documents WHERE id = p_document_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (v_d.owner_id = auth.uid() OR coalesce(private.is_ride_reviewer(), false)) THEN RAISE EXCEPTION 'NOT_FOUND: Document not found' USING ERRCODE = 'P0001'; END IF;
  IF v_d.file_deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_FOUND: This file was deleted because it is no longer needed' USING ERRCODE = 'P0001'; END IF;
  IF v_d.owner_id <> auth.uid() THEN PERFORM private.ride_audit(v_d.owner_id, 'OPEN_DOCUMENT', 'ride_documents', v_d.id, v_d.doc_category, v_d.status, v_d.status, NULL); END IF;
  RETURN jsonb_build_object('file_path', v_d.file_path, 'mime_type', v_d.mime_type);
END;
$$;

-- 8. Reviews -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.requeue_ride_review() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'pending' THEN RETURN NULL; END IF;
  IF NEW.vehicle_id IS NOT NULL THEN
    UPDATE public.ride_vehicles SET verification_status = 'pending', updated_at = now() WHERE id = NEW.vehicle_id AND owner_id = NEW.owner_id AND verification_status IN ('rejected', 'resubmission_required');
  ELSIF NEW.doc_category IN ('identity_age', 'profile_photo') THEN
    UPDATE public.ride_members SET membership_status = CASE WHEN membership_status = 'rejected' THEN 'pending' ELSE membership_status END,
      identity_verification_status = CASE WHEN NEW.doc_category = 'identity_age' AND identity_verification_status <> 'approved' THEN 'pending' ELSE identity_verification_status END, updated_at = now()
    WHERE user_id = NEW.owner_id AND membership_status IN ('pending', 'rejected');
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.notify_ride_review() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_what TEXT; v_owner UUID; v_status TEXT; v_reason TEXT; v_ok BOOLEAN; v_link TEXT;
BEGIN
  IF TG_TABLE_NAME = 'ride_members' THEN
    IF NEW.membership_status = OLD.membership_status OR NEW.membership_status NOT IN ('active', 'rejected', 'suspended') THEN RETURN NULL; END IF;
    v_what := 'RideMate membership'; v_owner := NEW.user_id; v_status := NEW.membership_status; v_link := '/customer/ridemate/verification';
    v_reason := CASE WHEN v_status = 'suspended' THEN NEW.suspension_reason END;
  ELSIF TG_TABLE_NAME = 'ride_vehicles' THEN
    IF NEW.verification_status = OLD.verification_status OR NEW.verification_status IN ('pending', 'under_review') THEN RETURN NULL; END IF;
    v_what := NEW.manufacturer || ' ' || NEW.model; v_owner := NEW.owner_id; v_status := NEW.verification_status; v_reason := CASE WHEN v_status <> 'approved' THEN NEW.rejection_reason END; v_link := '/customer/ridemate/vehicles#v' || NEW.id::text;
  ELSE
    IF NEW.status = OLD.status OR NEW.status IN ('pending', 'under_review', 'replaced') THEN RETURN NULL; END IF;
    v_what := private.ride_item_name(CASE WHEN NEW.doc_category = 'vehicle_photo' AND NEW.side IN ('front', 'rear', 'side') THEN 'photo_' || NEW.side ELSE NEW.doc_category END);
    v_owner := NEW.owner_id; v_status := NEW.status; v_reason := CASE WHEN v_status NOT IN ('approved', 'expired') THEN NEW.rejection_reason END;
    v_link := CASE WHEN NEW.vehicle_id IS NULL THEN '/customer/ridemate/verification#' || NEW.doc_category ELSE '/customer/ridemate/vehicles#v' || NEW.vehicle_id::text END;
  END IF;
  v_ok := v_status IN ('active', 'approved');
  PERFORM private.ride_notify(v_owner, CASE WHEN v_ok THEN 'REVIEW_APPROVED' ELSE 'REVIEW_NEEDS_ACTION' END,
    CASE v_status WHEN 'active' THEN 'You are a verified member' WHEN 'approved' THEN CASE WHEN TG_TABLE_NAME = 'ride_vehicles' THEN 'Vehicle verified' ELSE upper(left(v_what, 1)) || substr(v_what, 2) || ' approved' END
      WHEN 'expired' THEN 'Document expired' WHEN 'suspended' THEN 'Verification suspended' ELSE 'Changes needed: ' || v_what END,
    'Your ' || v_what || CASE v_status WHEN 'active' THEN ' is approved. You can now use RideMate as it opens in your state.' WHEN 'approved' THEN ' is approved.' WHEN 'expired' THEN ' has expired. Please send the new one.'
      WHEN 'suspended' THEN ' is suspended.' WHEN 'resubmission_required' THEN ' has to be sent again.' ELSE ' was not approved.' END || coalesce(' Reason: ' || nullif(trim(v_reason), ''), ''), v_link);
  RETURN NULL;
END;
$$;

-- After any decision: do published rides still stand, and is the driver complete now?
CREATE FUNCTION private.after_ride_review(p_user UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_licence UUID;
BEGIN
  PERFORM private.recheck_driver_rides(p_user);
  IF EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = p_user AND v.is_active AND private.ride_driver_ready(p_user, v.id, private.ist_today())) THEN
    SELECT document_id INTO v_licence FROM private.ride_checks(p_user, private.ist_today()) WHERE item = 'driving_licence';
    PERFORM private.ride_notify(p_user, 'REVIEW_APPROVED', 'You are a verified driver', 'Your licence and a vehicle are approved. You can offer rides when RideMate opens in your state.', '/customer/ridemate/drive', 'driver:' || v_licence::text);
  END IF;
END;
$$;

CREATE FUNCTION public.claim_ride_document(p_document_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_d public.ride_documents%ROWTYPE;
BEGIN
  SELECT * INTO v_d FROM public.ride_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Document not found' USING ERRCODE = 'P0001'; END IF;
  IF v_d.owner_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION: Cannot review own document' USING ERRCODE = 'P0001'; END IF;
  IF v_d.status NOT IN ('pending', 'under_review') THEN RAISE EXCEPTION 'INVALID_STATUS: This document is not waiting' USING ERRCODE = 'P0001'; END IF;
  IF v_d.status = 'pending' OR v_d.assigned_to IS DISTINCT FROM v_admin THEN
    UPDATE public.ride_documents SET status = 'under_review', assigned_to = v_admin WHERE id = p_document_id;
    PERFORM private.ride_audit(v_d.owner_id, 'START_REVIEW', 'ride_documents', p_document_id, v_d.doc_category, v_d.status, 'under_review', NULL);
  END IF;
  RETURN jsonb_build_object('status', 'under_review');
END;
$$;

DROP FUNCTION public.review_ride_document(UUID, TEXT, TEXT);
DROP FUNCTION public.revoke_ride_document(UUID, TEXT);
-- p_valid_until: the end date the reviewer read on the document (required for a college ID without one).
CREATE FUNCTION public.review_ride_document(p_document_id UUID, p_decision TEXT, p_rejection_reason TEXT DEFAULT NULL, p_valid_until DATE DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_d public.ride_documents%ROWTYPE; v_until DATE; v_item TEXT; v_owner UUID;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected', 'resubmission_required', 'suspended') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown decision' USING ERRCODE = 'P0001'; END IF;
  IF p_decision <> 'approved' AND length(trim(coalesce(p_rejection_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason the member can act on' USING ERRCODE = 'P0001'; END IF;
  -- Same lock as an upload, so a decision never lands on a copy that was just replaced.
  SELECT owner_id INTO v_owner FROM public.ride_documents WHERE id = p_document_id;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_docs:' || v_owner::text, 0));
  SELECT * INTO v_d FROM public.ride_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Document not found' USING ERRCODE = 'P0001'; END IF;
  IF v_d.owner_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION: Cannot review own document' USING ERRCODE = 'P0001'; END IF;
  IF v_d.status IN ('replaced', 'expired') OR v_d.status = p_decision OR (p_decision = 'suspended' AND v_d.status <> 'approved') THEN RAISE EXCEPTION 'INVALID_STATUS: This decision does not fit the current state' USING ERRCODE = 'P0001'; END IF;
  v_until := coalesce(p_valid_until, v_d.expires_at);
  IF p_decision = 'approved' THEN
    IF v_d.doc_category = 'identity_age' AND NOT EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = v_d.owner_id AND m.legal_name IS NOT NULL AND m.date_of_birth <= (private.ist_today() - interval '18 years')::date) THEN
      RAISE EXCEPTION 'PROFILE_REQUIRED: The member must enter their full name and date of birth first' USING ERRCODE = 'P0001';
    END IF;
    IF v_d.doc_category = 'driving_licence' AND coalesce(v_d.side, 'front') = 'front' AND (v_d.doc_number IS NULL OR coalesce(cardinality(v_d.licence_classes), 0) = 0) THEN RAISE EXCEPTION 'LICENCE_DETAILS_REQUIRED: The licence number and vehicle classes are missing' USING ERRCODE = 'P0001'; END IF;
    IF v_until IS NULL AND (v_d.doc_category IN ('rc', 'insurance', 'pollution', 'college_id') OR (v_d.doc_category = 'driving_licence' AND coalesce(v_d.side, 'front') = 'front')) THEN RAISE EXCEPTION 'VALID_UNTIL_REQUIRED: Enter until when this is valid' USING ERRCODE = 'P0001'; END IF;
    IF v_until < private.ist_today() THEN RAISE EXCEPTION 'DOCUMENT_EXPIRED: This document has already ended' USING ERRCODE = 'P0001'; END IF;
    IF v_d.doc_category = 'college_id' AND v_until > private.ist_today() + interval '5 years' THEN RAISE EXCEPTION 'VALIDATION_ERROR: A college ID can be valid for up to 5 years' USING ERRCODE = 'P0001'; END IF;
    IF v_d.doc_category <> 'additional' AND v_d.side IS DISTINCT FROM 'extra' THEN
      UPDATE public.ride_documents SET status = 'replaced', replaced_by_id = v_d.id WHERE owner_id = v_d.owner_id AND doc_category = v_d.doc_category AND vehicle_id IS NOT DISTINCT FROM v_d.vehicle_id
        AND coalesce(side, 'front') = coalesce(v_d.side, 'front') AND id <> v_d.id AND status IN ('approved', 'expired');
    END IF;
  END IF;
  UPDATE public.ride_documents SET status = p_decision, reviewed_by = v_admin, reviewed_at = now(), rejection_reason = CASE WHEN p_decision = 'approved' THEN NULL ELSE trim(p_rejection_reason) END, expires_at = v_until WHERE id = p_document_id;
  v_item := CASE WHEN v_d.doc_category = 'vehicle_photo' THEN 'photo_' || coalesce(v_d.side, 'front') ELSE v_d.doc_category END;
  PERFORM private.ride_audit(v_d.owner_id, CASE WHEN p_decision = 'approved' AND v_d.status = 'suspended' THEN 'RESTORE_DOCUMENT' ELSE 'REVIEW_DOCUMENT_' || upper(p_decision) END, 'ride_documents', p_document_id, v_item, v_d.status, p_decision, p_rejection_reason);
  IF v_d.doc_category = 'identity_age' THEN
    UPDATE public.ride_members SET identity_verification_status = CASE WHEN p_decision = 'approved' THEN 'approved' ELSE 'rejected' END, adult_verified_at = CASE WHEN p_decision = 'approved' THEN now() END, updated_at = now() WHERE user_id = v_d.owner_id;
  END IF;
  PERFORM private.after_ride_review(v_d.owner_id);
  RETURN jsonb_build_object('document_id', p_document_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_ride_member_phone(p_user_id UUID, p_note TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_phone TEXT;
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_note, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say how the number was checked' USING ERRCODE = 'P0001'; END IF;
  SELECT nullif(trim(phone), '') INTO v_phone FROM public.profiles WHERE id = p_user_id;
  IF v_phone IS NULL THEN RAISE EXCEPTION 'PHONE_REQUIRED: This member has no phone number on the profile' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET phone_verified_at = now(), verified_phone = v_phone, updated_at = now() WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_audit(p_user_id, 'CONFIRM_PHONE', 'ride_members', p_user_id, 'phone', 'pending', 'approved', p_note);
  PERFORM private.ride_notify(p_user_id, 'REVIEW_APPROVED', 'Phone number confirmed', 'We confirmed the phone number in your profile.', '/customer/ridemate/verification');
  PERFORM private.after_ride_review(p_user_id);
  RETURN jsonb_build_object('user_id', p_user_id, 'phone_verified', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_ride_membership(p_user_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_m public.ride_members%ROWTYPE; v_missing TEXT[];
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('active', 'rejected') THEN RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001'; END IF;
  IF p_decision = 'rejected' AND length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason the member can act on' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_m FROM public.ride_members WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_m.membership_status NOT IN ('pending', 'rejected') AND NOT (p_decision = 'rejected' AND v_m.membership_status = 'active') THEN RAISE EXCEPTION 'INVALID_STATUS: This member is not waiting' USING ERRCODE = 'P0001'; END IF;
  IF p_decision = 'active' THEN
    v_missing := private.ride_missing(p_user_id, private.ist_today(), ARRAY['member'], NULL, 'membership');
    IF 'identity' = ANY (v_missing) THEN RAISE EXCEPTION 'IDENTITY_REQUIRED: Approve this member''s identity and age proof first' USING ERRCODE = 'P0001'; END IF;
    IF v_missing <> '{}' THEN RAISE EXCEPTION 'ITEMS_REQUIRED: Still missing: %', (SELECT string_agg(private.ride_item_name(x), ', ') FROM unnest(v_missing) x) USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_document_requests WHERE owner_id = p_user_id AND vehicle_id IS NULL AND status = 'open') THEN RAISE EXCEPTION 'ITEMS_REQUIRED: A document you asked for has not arrived yet' USING ERRCODE = 'P0001'; END IF;
  END IF;
  UPDATE public.ride_members SET membership_status = p_decision, updated_at = now() WHERE user_id = p_user_id;
  PERFORM private.ride_audit(p_user_id, 'REVIEW_MEMBERSHIP_' || upper(p_decision), 'ride_members', p_user_id, 'membership', v_m.membership_status, p_decision, p_reason);
  PERFORM private.after_ride_review(p_user_id);
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_ride_vehicle(p_vehicle_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_v public.ride_vehicles%ROWTYPE; v_missing TEXT[];
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected', 'resubmission_required', 'suspended') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown decision' USING ERRCODE = 'P0001'; END IF;
  IF p_decision <> 'approved' AND length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason the member can act on' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.owner_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF NOT v_v.is_active OR v_v.verification_status = p_decision THEN RAISE EXCEPTION 'INVALID_STATUS: This decision does not fit the current state' USING ERRCODE = 'P0001'; END IF;
  IF p_decision = 'approved' THEN
    v_missing := private.ride_missing(v_v.owner_id, private.ist_today(), ARRAY['vehicle'], p_vehicle_id, 'details');
    IF v_v.manufacturing_year IS NULL THEN v_missing := array_append(v_missing, 'details'); END IF;
    IF v_missing <> '{}' THEN RAISE EXCEPTION 'ITEMS_REQUIRED: Still missing: %', (SELECT string_agg(private.ride_item_name(x), ', ') FROM unnest(v_missing) x) USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_document_requests WHERE vehicle_id = p_vehicle_id AND status = 'open') THEN RAISE EXCEPTION 'ITEMS_REQUIRED: A document you asked for has not arrived yet' USING ERRCODE = 'P0001'; END IF;
  END IF;
  UPDATE public.ride_vehicles SET verification_status = p_decision, verified_by = v_admin, verified_at = now(), rejection_reason = CASE WHEN p_decision = 'approved' THEN NULL ELSE trim(p_reason) END, updated_at = now() WHERE id = p_vehicle_id;
  PERFORM private.ride_audit(v_v.owner_id, CASE WHEN p_decision = 'approved' AND v_v.verification_status = 'suspended' THEN 'RESTORE_VEHICLE' ELSE 'REVIEW_VEHICLE_' || upper(p_decision) END, 'ride_vehicles', p_vehicle_id, 'details', v_v.verification_status, p_decision, p_reason);
  PERFORM private.after_ride_review(v_v.owner_id);
  RETURN jsonb_build_object('vehicle_id', p_vehicle_id, 'verification_status', p_decision);
END;
$$;

CREATE FUNCTION public.request_ride_document(p_user_id UUID, p_vehicle_id UUID, p_category TEXT, p_side TEXT, p_instructions TEXT, p_needs_code BOOLEAN DEFAULT false) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_id UUID; v_d RECORD; v_side TEXT := nullif(p_side, '');
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_instructions, ''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Say what the member should send' USING ERRCODE = 'P0001'; END IF;
  IF p_category IS NULL OR p_category NOT IN ('identity_age', 'profile_photo', 'college_id', 'driving_licence', 'rc', 'insurance', 'pollution', 'vehicle_photo', 'additional') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown document' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = p_user_id) OR (p_vehicle_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = p_user_id AND is_active)) THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF (p_vehicle_id IS NULL) = (p_category IN ('rc', 'insurance', 'pollution', 'vehicle_photo')) AND p_category <> 'additional' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose the vehicle' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_document_requests (owner_id, vehicle_id, doc_category, side, instructions, needs_code, created_by)
  VALUES (p_user_id, p_vehicle_id, p_category, v_side, trim(p_instructions), coalesce(p_needs_code, false) AND p_category = 'vehicle_photo', v_admin) ON CONFLICT DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'ALREADY_REQUESTED: You already asked for this' USING ERRCODE = 'P0001'; END IF;
  -- Asking for a new copy means the old one is no longer enough.
  IF p_category <> 'additional' THEN
    FOR v_d IN SELECT id, status FROM public.ride_documents WHERE owner_id = p_user_id AND doc_category = p_category AND vehicle_id IS NOT DISTINCT FROM p_vehicle_id AND (v_side IS NULL OR side IS NOT DISTINCT FROM v_side)
      AND side IS DISTINCT FROM 'extra' AND status IN ('pending', 'under_review', 'approved') LOOP
      UPDATE public.ride_documents SET status = 'resubmission_required', rejection_reason = trim(p_instructions), reviewed_by = v_admin, reviewed_at = now() WHERE id = v_d.id;
      PERFORM private.ride_audit(p_user_id, 'REVIEW_DOCUMENT_RESUBMISSION_REQUIRED', 'ride_documents', v_d.id, p_category, v_d.status, 'resubmission_required', p_instructions);
    END LOOP;
  END IF;
  PERFORM private.ride_audit(p_user_id, CASE WHEN p_category = 'vehicle_photo' THEN 'REQUEST_FRESH_PHOTO' ELSE 'REQUEST_DOCUMENT' END, 'ride_document_requests', v_id, coalesce('photo_' || CASE WHEN p_category = 'vehicle_photo' THEN v_side END, p_category), NULL, 'open', p_instructions);
  PERFORM private.ride_notify(p_user_id, 'REVIEW_NEEDS_ACTION', CASE WHEN p_category = 'vehicle_photo' THEN 'New vehicle photo needed' ELSE 'Please send: ' || private.ride_item_name(p_category) END, trim(p_instructions),
    CASE WHEN p_vehicle_id IS NULL THEN '/customer/ridemate/verification' ELSE '/customer/ridemate/vehicles#v' || p_vehicle_id::text END, 'request:' || v_id::text);
  PERFORM private.after_ride_review(p_user_id);
  RETURN jsonb_build_object('request_id', v_id);
END;
$$;
CREATE FUNCTION public.cancel_ride_document_request(p_request_id UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_r public.ride_document_requests%ROWTYPE;
BEGIN
  PERFORM private.require_ride_admin();
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_document_requests SET status = 'cancelled', closed_at = now() WHERE id = p_request_id AND status = 'open' RETURNING * INTO v_r;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_audit(v_r.owner_id, 'CANCEL_REQUEST', 'ride_document_requests', p_request_id, v_r.doc_category, 'open', 'cancelled', p_reason);
  RETURN jsonb_build_object('status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.suspend_ride_member(p_user_id UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_old TEXT;
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Suspension reason required' USING ERRCODE = 'P0001'; END IF;
  SELECT membership_status INTO v_old FROM public.ride_members WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Member not found' USING ERRCODE = 'P0001'; END IF;
  IF v_old IN ('suspended', 'deactivated') THEN RAISE EXCEPTION 'INVALID_STATUS: This member is not active' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET membership_status = 'suspended', suspended_at = now(), suspension_reason = trim(p_reason), updated_at = now() WHERE user_id = p_user_id;
  PERFORM private.ride_audit(p_user_id, 'SUSPEND_MEMBER', 'ride_members', p_user_id, 'membership', v_old, 'suspended', p_reason);
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', 'suspended');
END;
$$;
-- Bringing someone back does not skip a check: with anything missing they are pending again.
CREATE OR REPLACE FUNCTION public.reinstate_ride_member(p_user_id UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_new TEXT;
BEGIN
  PERFORM private.require_ride_admin();
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason' USING ERRCODE = 'P0001'; END IF;
  v_new := CASE WHEN private.ride_missing(p_user_id, private.ist_today(), ARRAY['member'], NULL, 'membership') = '{}' THEN 'active' ELSE 'pending' END;
  UPDATE public.ride_members SET membership_status = v_new, suspended_at = NULL, suspension_reason = NULL, updated_at = now() WHERE user_id = p_user_id AND membership_status = 'suspended';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Suspended member not found' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_audit(p_user_id, 'REINSTATE_MEMBER', 'ride_members', p_user_id, 'membership', 'suspended', v_new, p_reason);
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', v_new);
END;
$$;

CREATE FUNCTION public.resolve_ride_registration_conflict(p_conflict_id UUID, p_release BOOLEAN, p_note TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_c public.ride_registration_conflicts%ROWTYPE; v_v public.ride_vehicles%ROWTYPE;
BEGIN
  IF length(trim(coalesce(p_note, ''))) < 10 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write what you checked (at least 10 characters)' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_c FROM public.ride_registration_conflicts WHERE id = p_conflict_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = v_c.vehicle_id FOR UPDATE;
  IF v_admin IN (v_c.claimant_id, v_v.owner_id) THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_registration_conflicts SET status = CASE WHEN p_release THEN 'released' ELSE 'kept' END, note = trim(p_note), handled_by = v_admin, handled_at = now() WHERE id = p_conflict_id;
  IF p_release THEN
    UPDATE public.ride_vehicles SET is_active = false, verification_status = 'rejected', rejection_reason = 'The number plate belongs to another member.', updated_at = now() WHERE id = v_v.id;
    PERFORM private.recheck_driver_rides(v_v.owner_id);
  END IF;
  PERFORM private.ride_audit(v_v.owner_id, CASE WHEN p_release THEN 'RELEASE_PLATE' ELSE 'KEEP_PLATE' END, 'ride_vehicles', v_v.id, 'details', v_v.verification_status, CASE WHEN p_release THEN 'rejected' ELSE v_v.verification_status END, p_note);
  PERFORM private.ride_notify(v_c.claimant_id, CASE WHEN p_release THEN 'REVIEW_APPROVED' ELSE 'REVIEW_NEEDS_ACTION' END, 'Number plate checked',
    CASE WHEN p_release THEN 'You can now add the vehicle with this number plate.' ELSE 'This number plate stays with the member who registered it.' END, '/customer/ridemate/vehicles', 'conflict:' || p_conflict_id::text);
  RETURN jsonb_build_object('status', CASE WHEN p_release THEN 'released' ELSE 'kept' END);
END;
$$;

-- 9. Expiry, in Indian time. The job only sends notices and tidies up: publishing and booking check the dates themselves. -------
CREATE OR REPLACE FUNCTION public.check_ride_document_expiries() RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_d RECORD; v_today DATE := private.ist_today(); v_days INTEGER[]; v_step INTEGER; v_expired INTEGER := 0; v_reminded INTEGER := 0; v_flagged INTEGER := 0;
BEGIN
  SELECT expiry_reminder_days INTO v_days FROM public.ride_feature_flags WHERE id = 1;
  FOR v_d IN SELECT * FROM public.ride_documents WHERE status = 'approved' AND expires_at < v_today ORDER BY owner_id, id FOR UPDATE LOOP
    UPDATE public.ride_documents SET status = 'expired' WHERE id = v_d.id; -- the trigger tells the member
    PERFORM private.ride_audit(v_d.owner_id, 'EXPIRED', 'ride_documents', v_d.id, v_d.doc_category, 'approved', 'expired', NULL);
    v_expired := v_expired + 1;
    v_flagged := v_flagged + private.recheck_driver_rides(v_d.owner_id);
  END LOOP;
  FOR v_d IN SELECT id, owner_id, vehicle_id, doc_category, expires_at, expires_at - v_today AS days FROM public.ride_documents d WHERE status = 'approved' AND expires_at BETWEEN v_today AND v_today + (SELECT max(x) FROM unnest(v_days) x)
    -- No reminder when the new copy is already with us.
    AND NOT EXISTS (SELECT 1 FROM public.ride_documents n WHERE n.owner_id = d.owner_id AND n.doc_category = d.doc_category AND n.vehicle_id IS NOT DISTINCT FROM d.vehicle_id AND n.status IN ('pending', 'under_review') AND n.created_at > d.created_at) LOOP
    SELECT min(x) INTO v_step FROM unnest(v_days) x WHERE x >= v_d.days;
    IF private.ride_notify(v_d.owner_id, 'DOCUMENT_EXPIRING', CASE WHEN v_d.days = 0 THEN 'Document ends today' ELSE 'Document ends soon' END,
      'Your ' || private.ride_item_name(v_d.doc_category) || ' is valid until ' || to_char(v_d.expires_at, 'DD Mon YYYY') || '. Send the new one before then.',
      CASE WHEN v_d.vehicle_id IS NULL THEN '/customer/ridemate/verification#' || v_d.doc_category ELSE '/customer/ridemate/vehicles#v' || v_d.vehicle_id::text END, 'expiring:' || v_d.id::text || ':' || v_step::text)
    THEN v_reminded := v_reminded + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('expired', v_expired, 'reminded', v_reminded, 'flagged_rides', v_flagged);
END;
$$;

-- 10. What each side sees -----------------------------------------------------------------------------------------
CREATE FUNCTION private.ride_checks_json(p_user UUID, p_scope TEXT, p_vehicle UUID DEFAULT NULL) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.item, 'required', c.required, 'status', c.status, 'reason', CASE WHEN c.status IN ('rejected', 'resubmission_required', 'suspended') THEN c.reason END,
    'expires_at', c.expires_at, 'document_id', c.document_id, 'sent_at', c.sent_at, 'renewal', c.renewal)), '[]'::jsonb)
  FROM private.ride_checks(p_user, private.ist_today(), p_vehicle) c WHERE c.scope = p_scope;
$$;

CREATE FUNCTION public.get_my_ride_verification() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_on DATE := private.ist_today();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  RETURN (SELECT jsonb_build_object(
    'profile', to_jsonb(m) - 'id' - 'verified_phone', 'phone', p.phone, 'email', u.email,
    'student', (SELECT to_jsonb(s) - 'user_id' FROM public.ride_student_profiles s WHERE s.user_id = v_uid),
    'badges', jsonb_build_object('member', private.ride_member_ready(v_uid), 'student', private.ride_student_ready(v_uid),
      'driver', EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = v_uid AND v.is_active AND private.ride_driver_ready(v_uid, v.id, v_on))),
    'member', private.ride_checks_json(v_uid, 'member'), 'student_checks', private.ride_checks_json(v_uid, 'student'), 'driver', private.ride_checks_json(v_uid, 'driver'),
    'licence_classes', (SELECT to_jsonb(d.licence_classes) FROM public.ride_documents d WHERE d.owner_id = v_uid AND d.doc_category = 'driving_licence' AND coalesce(d.side, 'front') = 'front' AND d.status <> 'replaced' ORDER BY (d.status = 'approved') DESC, d.created_at DESC LIMIT 1),
    'vehicles', (SELECT coalesce(jsonb_agg(to_jsonb(v) - 'owner_id' - 'verified_by' || jsonb_build_object('checks', private.ride_checks_json(v_uid, 'vehicle', v.id), 'ready', private.ride_driver_ready(v_uid, v.id, v_on), 'licence_fits', private.ride_licence_covers(v_uid, v.vehicle_type)) ORDER BY v.created_at DESC), '[]'::jsonb)
      FROM public.ride_vehicles v WHERE v.owner_id = v_uid AND v.is_active),
    'requests', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'vehicle_id', r.vehicle_id, 'category', r.doc_category, 'side', r.side, 'instructions', r.instructions, 'needs_code', r.needs_code, 'created_at', r.created_at) ORDER BY r.created_at), '[]'::jsonb)
      FROM public.ride_document_requests r WHERE r.owner_id = v_uid AND r.status = 'open'),
    'conflicts', (SELECT count(*) FROM public.ride_registration_conflicts c WHERE c.claimant_id = v_uid AND c.status = 'open'),
    'rides_to_fix', (SELECT count(*) FROM public.rides r WHERE r.rider_id = v_uid AND r.needs_review AND r.status IN ('PUBLISHED', 'FULL')),
    -- Who decided is not shown. Openings by reviewers are for the audit only.
    'history', (SELECT coalesce(jsonb_agg(h ORDER BY h.created_at DESC), '[]'::jsonb) FROM (SELECT a.action, a.item, a.previous_status, a.new_status, a.reason, a.created_at FROM public.ride_verification_audit a
      WHERE a.target_user_id = v_uid AND a.action NOT IN ('OPEN_DOCUMENT', 'START_REVIEW') ORDER BY a.created_at DESC LIMIT 40) h))
    FROM public.profiles p JOIN auth.users u ON u.id = p.id LEFT JOIN public.ride_members m ON m.user_id = p.id WHERE p.id = v_uid);
END;
$$;

-- The work of a reviewer, oldest first.
CREATE FUNCTION public.get_ride_review_queue(p_queue TEXT, p_search TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0) RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_q TEXT := nullif(trim(p_search), ''); v_like TEXT := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%'; v_cats TEXT[];
BEGIN
  PERFORM private.require_ride_admin();
  IF p_queue = 'conflicts' THEN
    RETURN QUERY SELECT jsonb_build_object('id', c.id, 'user_id', v.owner_id, 'registration', c.registration_number, 'owner', o.display_name, 'claimant', m.display_name, 'claimant_id', c.claimant_id, 'vehicle', v.manufacturer || ' ' || v.model, 'status', c.status, 'created_at', c.created_at)
      FROM public.ride_registration_conflicts c JOIN public.ride_vehicles v ON v.id = c.vehicle_id LEFT JOIN public.ride_members o ON o.user_id = v.owner_id LEFT JOIN public.ride_members m ON m.user_id = c.claimant_id
      WHERE c.status = 'open' ORDER BY c.created_at LIMIT 30 OFFSET greatest(0, p_offset);
    RETURN;
  END IF;
  IF p_queue = 'rides' THEN
    RETURN QUERY SELECT jsonb_build_object('id', r.id, 'user_id', r.rider_id, 'reference', r.ride_reference, 'status', r.status, 'driver', m.display_name, 'pickup_name', r.pickup_name, 'destination_name', r.destination_name, 'departure_at', r.departure_at,
        'seats_offered', r.seats_offered, 'reserved_seats', r.reserved_seats, 'note', r.review_note)
      FROM public.rides r LEFT JOIN public.ride_members m ON m.user_id = r.rider_id WHERE r.needs_review AND r.status IN ('PUBLISHED', 'FULL') AND r.departure_at > now() ORDER BY r.departure_at LIMIT 30 OFFSET greatest(0, p_offset);
    RETURN;
  END IF;
  v_cats := CASE p_queue WHEN 'identity' THEN ARRAY['identity_age', 'profile_photo'] WHEN 'student' THEN ARRAY['college_id'] WHEN 'driver' THEN ARRAY['driving_licence'] WHEN 'photos' THEN ARRAY['vehicle_photo'] WHEN 'papers' THEN ARRAY['rc', 'pollution', 'additional']
    WHEN 'insurance' THEN ARRAY['insurance'] ELSE ARRAY['identity_age', 'profile_photo', 'college_id', 'driving_licence', 'vehicle_photo', 'rc', 'pollution', 'insurance', 'additional'] END;
  IF p_queue NOT IN ('identity', 'student', 'driver', 'photos', 'papers', 'insurance', 'expired', 'resubmission', 'corrected', 'suspended') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown list' USING ERRCODE = 'P0001'; END IF;
  RETURN QUERY SELECT jsonb_build_object('id', d.id, 'user_id', d.owner_id, 'owner', coalesce(m.legal_name, m.display_name), 'applicant_category', m.member_category, 'category', d.doc_category, 'side', d.side, 'doc_type', d.doc_type, 'status', d.status, 'reason', d.rejection_reason,
      'expires_at', d.expires_at, 'created_at', d.created_at, 'vehicle', v.manufacturer || ' ' || v.model, 'registration', v.registration_number, 'reviewer', a.full_name,
      'earlier_decisions', (SELECT count(*) FROM public.ride_verification_audit h WHERE h.target_user_id = d.owner_id AND h.action LIKE 'REVIEW\_%'),
      'corrected', EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.replaced_by_id = d.id AND o.rejection_reason IS NOT NULL),
      'missing', to_jsonb(private.ride_missing(d.owner_id, private.ist_today(), CASE WHEN d.vehicle_id IS NOT NULL THEN ARRAY['vehicle'] WHEN d.doc_category = 'driving_licence' THEN ARRAY['driver'] WHEN d.doc_category = 'college_id' THEN ARRAY['student'] ELSE ARRAY['member'] END, d.vehicle_id)))
    FROM public.ride_documents d JOIN public.ride_members m ON m.user_id = d.owner_id LEFT JOIN public.ride_vehicles v ON v.id = d.vehicle_id LEFT JOIN public.profiles a ON a.id = d.assigned_to
    WHERE d.doc_category = ANY (v_cats) AND (v.id IS NULL OR v.is_active)
      AND CASE p_queue WHEN 'expired' THEN d.status = 'expired' OR (d.status = 'approved' AND d.expires_at < private.ist_today()) WHEN 'suspended' THEN d.status = 'suspended'
        WHEN 'resubmission' THEN d.status IN ('resubmission_required', 'rejected')
        WHEN 'corrected' THEN d.status IN ('pending', 'under_review') AND EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.replaced_by_id = d.id AND o.rejection_reason IS NOT NULL)
        ELSE d.status IN ('pending', 'under_review') END
      AND (v_q IS NULL OR m.display_name ILIKE v_like OR m.legal_name ILIKE v_like OR v.registration_number LIKE upper(replace(v_like, ' ', '')))
    ORDER BY d.created_at, d.id LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

CREATE FUNCTION public.get_ride_review_counts() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN (SELECT jsonb_build_object(
      'identity', count(*) FILTER (WHERE w AND doc_category IN ('identity_age', 'profile_photo')), 'student', count(*) FILTER (WHERE w AND doc_category = 'college_id'), 'driver', count(*) FILTER (WHERE w AND doc_category = 'driving_licence'),
      'photos', count(*) FILTER (WHERE w AND doc_category = 'vehicle_photo'), 'papers', count(*) FILTER (WHERE w AND doc_category IN ('rc', 'pollution', 'additional')), 'insurance', count(*) FILTER (WHERE w AND doc_category = 'insurance'),
      'expired', count(*) FILTER (WHERE status = 'expired' OR (status = 'approved' AND expires_at < private.ist_today())), 'resubmission', count(*) FILTER (WHERE status IN ('resubmission_required', 'rejected')), 'suspended', count(*) FILTER (WHERE status = 'suspended'),
      'corrected', count(*) FILTER (WHERE w AND corrected)) FROM (
        SELECT d.*, d.status IN ('pending', 'under_review') AS w, EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.replaced_by_id = d.id AND o.rejection_reason IS NOT NULL) AS corrected
        FROM public.ride_documents d LEFT JOIN public.ride_vehicles v ON v.id = d.vehicle_id WHERE d.status <> 'replaced' AND (v.id IS NULL OR v.is_active)) x)
    || jsonb_build_object('members', (SELECT count(*) FROM public.ride_members WHERE membership_status = 'pending'), 'vehicles', (SELECT count(*) FROM public.ride_vehicles WHERE is_active AND verification_status = 'pending'),
      'suspended_members', (SELECT count(*) FROM public.ride_members WHERE membership_status = 'suspended'), 'suspended_vehicles', (SELECT count(*) FROM public.ride_vehicles WHERE is_active AND verification_status = 'suspended'),
      'conflicts', (SELECT count(*) FROM public.ride_registration_conflicts WHERE status = 'open'),
      'reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW')), 'urgent', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW') AND category = 'sos'), 'rides', (SELECT count(*) FROM public.rides WHERE needs_review AND status IN ('PUBLISHED', 'FULL') AND departure_at > now()));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_member(p_user_id UUID) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_out JSONB; v_on DATE := private.ist_today();
BEGIN
  PERFORM private.require_ride_admin();
  SELECT jsonb_build_object('user_id', m.user_id, 'name', m.display_name, 'legal_name', m.legal_name, 'date_of_birth', m.date_of_birth, 'city', m.city, 'state', m.state, 'category', m.member_category, 'email', u.email,
      'phone', p.phone, 'phone_verified_at', CASE WHEN m.verified_phone = p.phone THEN m.phone_verified_at END, 'status', m.membership_status, 'identity', m.identity_verification_status,
      'suspension_reason', m.suspension_reason, 'created_at', m.created_at, 'person', private.ride_public_person(m.user_id),
      'student', (SELECT to_jsonb(s) - 'user_id' FROM public.ride_student_profiles s WHERE s.user_id = m.user_id),
      'checks', private.ride_checks_json(m.user_id, 'member') || private.ride_checks_json(m.user_id, 'student') || private.ride_checks_json(m.user_id, 'driver'),
      'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'category', d.doc_category, 'side', d.side, 'doc_type', d.doc_type, 'number', d.doc_number, 'classes', d.licence_classes, 'code', d.challenge_code, 'status', d.status, 'expires_at', d.expires_at,
          'reason', d.rejection_reason, 'mime_type', d.mime_type, 'vehicle_id', d.vehicle_id, 'created_at', d.created_at, 'reviewer', r.full_name,
          'corrected', EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.replaced_by_id = d.id AND o.rejection_reason IS NOT NULL),
          -- The same file or licence number in another account is a reason to look closer.
          'also_used', EXISTS (SELECT 1 FROM public.ride_documents o WHERE o.owner_id <> d.owner_id AND (o.content_hash = d.content_hash OR (o.doc_number = d.doc_number AND o.doc_category = d.doc_category)))) ORDER BY d.created_at DESC), '[]'::jsonb)
        FROM public.ride_documents d LEFT JOIN public.profiles r ON r.id = d.assigned_to WHERE d.owner_id = m.user_id AND d.status <> 'replaced'),
      'vehicles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'vehicle', v.vehicle_colour || ' ' || v.manufacturer || ' ' || v.model, 'vehicle_type', v.vehicle_type, 'registration', v.registration_number, 'year', v.manufacturing_year, 'fuel', v.fuel_type,
          'capacity', v.registered_seating_capacity, 'status', v.verification_status, 'is_active', v.is_active, 'reason', v.rejection_reason, 'ready', private.ride_driver_ready(m.user_id, v.id, v_on), 'licence_fits', private.ride_licence_covers(m.user_id, v.vehicle_type),
          'checks', CASE WHEN v.is_active THEN private.ride_checks_json(m.user_id, 'vehicle', v.id) ELSE '[]'::jsonb END) ORDER BY v.is_active DESC, v.created_at DESC), '[]'::jsonb) FROM public.ride_vehicles v WHERE v.owner_id = m.user_id),
      'requests', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'vehicle_id', q.vehicle_id, 'category', q.doc_category, 'side', q.side, 'instructions', q.instructions, 'created_at', q.created_at) ORDER BY q.created_at), '[]'::jsonb) FROM public.ride_document_requests q WHERE q.owner_id = m.user_id AND q.status = 'open'),
      'reports', (SELECT count(*) FROM public.ride_safety_reports s WHERE s.reported_id = m.user_id),
      'history', (SELECT coalesce(jsonb_agg(h ORDER BY h.created_at DESC), '[]'::jsonb) FROM (SELECT a.action, a.item, a.previous_status, a.new_status, a.reason, a.created_at, r.full_name AS actor FROM public.ride_verification_audit a LEFT JOIN public.profiles r ON r.id = a.actor_id
        WHERE a.target_user_id = m.user_id ORDER BY a.created_at DESC LIMIT 40) h))
    INTO v_out FROM public.ride_members m JOIN auth.users u ON u.id = m.user_id LEFT JOIN public.profiles p ON p.id = m.user_id WHERE m.user_id = p_user_id;
  IF v_out IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN v_out;
END;
$$;

-- 11. Who may call what ------------------------------------------------------------------------------------------
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE (n.nspname = 'private' AND p.proname IN ('keep_ride_audit', 'ride_audit', 'ride_notify', 'ist_today', 'ride_item_name', 'ride_licence_fits', 'ride_licence_covers', 'ride_checks', 'ride_missing', 'ride_member_ready', 'ride_student_ready', 'recheck_driver_rides', 'save_ride_details',
        'ride_plate_ok', 'check_ride_vehicle', 'tell_ride_reviewers', 'check_ride_upload', 'after_ride_review', 'ride_checks_json'))
      OR (n.nspname = 'public' AND p.proname IN ('register_ride_member', 'update_ride_profile', 'accept_ride_driver_rules', 'register_ride_vehicle', 'update_ride_vehicle', 'start_ride_photo_code', 'check_ride_upload', 'save_ride_upload', 'open_ride_document', 'claim_ride_document',
        'review_ride_document', 'request_ride_document', 'cancel_ride_document_request', 'resolve_ride_registration_conflict', 'get_my_ride_verification', 'get_ride_review_queue', 'get_ride_review_counts')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.sig);
    IF f.nspname = 'public' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s', f.sig, CASE WHEN f.proname = 'save_ride_upload' THEN 'service_role' ELSE 'authenticated' END); END IF;
  END LOOP;
END $$;
-- The upload function now saves through save_ride_upload and has no direct right on the documents any more.
REVOKE INSERT (owner_id, vehicle_id, doc_category, file_path, file_name, mime_type, file_size, expires_at), SELECT (id, status) ON public.ride_documents FROM service_role;
REVOKE SELECT (user_id, is_active, revoked_at) ON public.ride_reviewers FROM service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('ridemate-document-expiry-daily', '40 18,0 * * *', 'select public.check_ride_document_expiries();'); -- 00:10 and 06:10 in India
  END IF;
END $$;
