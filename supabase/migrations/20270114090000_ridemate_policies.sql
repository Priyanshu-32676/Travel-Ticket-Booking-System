-- RideMate as a limited-service community platform: legal requirements that have to be recorded before rides or payments open,
-- policy acceptance, limits that keep drivers non-commercial, complaints with deadlines, account decisions with appeals,
-- insurance status, and the voluntary fraud assistance programme (switched off).

-- 1. What has to be on record before something is switched on --------------------------------------------
ALTER TABLE public.ride_feature_flags
  ADD COLUMN fraud_assistance_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN policy_version TEXT NOT NULL DEFAULT '2026-12-31-draft';
GRANT SELECT (fraud_assistance_enabled) ON public.ride_feature_flags TO anon; -- the website asks for all switches in one call, also before signing in

CREATE TABLE public.ride_compliance_items (
  key TEXT PRIMARY KEY, sort INTEGER NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL,
  needed_for TEXT[] NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'documented')),
  reference TEXT, note TEXT, updated_by UUID REFERENCES auth.users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'open' OR (length(reference) >= 5 AND length(note) >= 20))
);
INSERT INTO public.ride_compliance_items (key, sort, title, detail, needed_for) VALUES
  ('aggregator_position', 1, 'State licence or written legal opinion', 'Section 93 of the Motor Vehicles Act asks a digital marketplace that connects passengers with drivers for a State licence. Record the licence, or a written opinion of an advocate that none is needed.', '{public_rides_enabled,bookings_enabled,payments_enabled}'),
  ('insurance_position', 2, 'Insurance position', 'Written advice on what cover drivers and passengers need and whether RideMate has to arrange or check any of it.', '{public_rides_enabled,bookings_enabled}'),
  ('two_wheeler_position', 3, 'Permission for bikes and scooties', 'Several States treat two-wheeler pooling separately. Needed while bikes or scooties are open in any State.', '{public_rides_enabled,bookings_enabled}'),
  ('policies_approved', 4, 'Policies reviewed and approved', 'Review of all RideMate policies by a qualified Indian lawyer, and your approval.', '{public_rides_enabled,bookings_enabled,payments_enabled,fraud_assistance_enabled}'),
  ('grievance_officer', 5, 'Grievance officer', 'Name, contact and designation of the person who handles complaints, published on the website.', '{public_rides_enabled,bookings_enabled,payments_enabled}'),
  ('business_registration', 6, 'Business registration', 'Legal name, registered office and registration of the business that runs RideMate.', '{public_rides_enabled,bookings_enabled,payments_enabled}'),
  ('payment_provider', 7, 'Payment provider approval', 'Written approval of the payment provider to collect money for drivers and pass it on.', '{payments_enabled}'),
  ('tax_position', 8, 'Tax position', 'Written advice on GST for the platform fee and for the shared travel cost.', '{payments_enabled}'),
  ('fraud_budget', 9, 'Fraud assistance budget', 'Approved budget for voluntary assistance, from the platform''s own money.', '{fraud_assistance_enabled}'),
  ('fraud_procedure', 10, 'Fraud assistance procedure', 'Approved steps: who checks, who approves, who pays and what evidence is needed.', '{fraud_assistance_enabled}');
ALTER TABLE public.ride_compliance_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_compliance_items FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.ride_two_wheelers_open() RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_regions WHERE is_enabled AND (motorcycle_enabled OR scooter_enabled)) $$;

CREATE FUNCTION private.ride_compliance_missing(p_flag TEXT) RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(c.title ORDER BY c.sort), '{}') FROM public.ride_compliance_items c
  WHERE p_flag = ANY (c.needed_for) AND c.status <> 'documented' AND (c.key <> 'two_wheeler_position' OR private.ride_two_wheelers_open()) $$;

CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag TEXT, p_enabled BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_missing TEXT[];
BEGIN
  IF p_enabled IS NULL OR p_flag IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'college_rides_enabled', 'cleanup_enabled', 'maintenance_mode', 'fraud_assistance_enabled') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Unknown setting' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Record who approved this change and why (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  IF p_enabled THEN
    v_missing := private.ride_compliance_missing(p_flag);
    IF v_missing <> '{}' THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: First record this under Legal requirements: %', array_to_string(v_missing, ', ') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  EXECUTE format('UPDATE public.ride_feature_flags SET %I = $1, updated_by = $2, updated_at = now() WHERE id = 1', p_flag) USING p_enabled, v_admin;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FLAG', p_flag, jsonb_build_object('enabled', p_enabled, 'note', trim(p_note)));
  RETURN jsonb_build_object('flag', p_flag, 'enabled', p_enabled);
END;
$$;

CREATE FUNCTION public.get_ride_compliance() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'items', (SELECT jsonb_agg(to_jsonb(c) - 'updated_by' || jsonb_build_object('by', p.full_name) ORDER BY c.sort) FROM public.ride_compliance_items c LEFT JOIN public.profiles p ON p.id = c.updated_by),
    'missing', (SELECT jsonb_object_agg(f, to_jsonb(private.ride_compliance_missing(f))) FROM unnest(ARRAY['public_rides_enabled', 'bookings_enabled', 'payments_enabled', 'fraud_assistance_enabled']) f));
END;
$$;

-- Taking a record back switches off everything that depended on it.
CREATE FUNCTION public.set_ride_compliance_item(p_key TEXT, p_documented BOOLEAN, p_reference TEXT, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_flag TEXT; v_on BOOLEAN; v_off TEXT[] := '{}';
BEGIN
  IF p_documented IS NULL OR length(trim(coalesce(p_note, ''))) < 20 OR (p_documented AND length(trim(coalesce(p_reference, ''))) < 5) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Write the reference of the document, and who gave it and when (at least 20 characters)' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_compliance_items SET status = CASE WHEN p_documented THEN 'documented' ELSE 'open' END, reference = nullif(trim(p_reference), ''),
    note = trim(p_note), updated_by = v_admin, updated_at = now() WHERE key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_COMPLIANCE', p_key, jsonb_build_object('documented', p_documented, 'reference', trim(p_reference), 'note', trim(p_note)));
  IF NOT p_documented THEN
    FOREACH v_flag IN ARRAY ARRAY['public_rides_enabled', 'bookings_enabled', 'payments_enabled', 'fraud_assistance_enabled'] LOOP
      SELECT (to_jsonb(f)->>v_flag)::boolean INTO v_on FROM public.ride_feature_flags f WHERE f.id = 1;
      IF v_on AND private.ride_compliance_missing(v_flag) <> '{}' THEN
        PERFORM public.set_ride_feature_flag(v_flag, false, 'Switched off: ' || p_key || ' is no longer documented');
        v_off := v_off || v_flag;
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('key', p_key, 'documented', p_documented, 'switched_off', to_jsonb(v_off));
END;
$$;

-- 2. States with their own cost-sharing rules --------------------------------------------------------------
-- Maharashtra Motor Vehicle Aggregator Rules, 2026: private pooling is for motor cars only (rule 2), one traveller pays at most 25 percent
-- and all travellers together at most 50 percent of the cost of the ride (rule 33).
ALTER TABLE public.ride_regions
  ADD COLUMN max_passenger_percent NUMERIC(5,2) CHECK (max_passenger_percent BETWEEN 1 AND 100),
  ADD COLUMN max_total_percent NUMERIC(5,2) CHECK (max_total_percent BETWEEN 1 AND 100),
  ADD COLUMN cars_only BOOLEAN NOT NULL DEFAULT false,
  ALTER COLUMN updated_by DROP NOT NULL; -- a rule of the law is not a decision of a reviewer
INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note)
  VALUES ('maharashtra', false, false, false, false, 'Not opened yet') ON CONFLICT (state) DO NOTHING;
UPDATE public.ride_regions SET cars_only = true, motorcycle_enabled = false, scooter_enabled = false, max_passenger_percent = 25, max_total_percent = 50, updated_at = now()
  WHERE state = 'maharashtra';

CREATE FUNCTION private.guard_ride_region() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.is_enabled AND (NEW.motorcycle_enabled OR NEW.scooter_enabled) THEN
    IF NEW.cars_only THEN
      RAISE EXCEPTION 'CARS_ONLY: Pooling rules of this State cover motor cars only. Switch bikes and scooties off for %', initcap(NEW.state) USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND public_rides_enabled)
      AND EXISTS (SELECT 1 FROM public.ride_compliance_items WHERE key = 'two_wheeler_position' AND status <> 'documented') THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: First record the permission for bikes and scooties under Legal requirements' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_region_guard BEFORE INSERT OR UPDATE ON public.ride_regions FOR EACH ROW EXECUTE FUNCTION private.guard_ride_region();

-- The running cost is divided by everyone in the vehicle, so the driver always bears a share. A State may set a lower limit.
CREATE OR REPLACE FUNCTION private.ride_contribution_cap(p_ride_id UUID, p_seats INTEGER)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (floor(
    least(r.route_distance_meters, extensions.ST_Distance(r.pickup_point, r.destination_point) * 1.6 + 5000) / 1000
    * CASE WHEN private.is_two_wheeler(v.vehicle_type) THEN f.two_wheeler_paise_per_km ELSE f.car_paise_per_km END
    * least(1.0 / (r.existing_occupants + p_seats), g.each / 100.0, g.total / 100.0 / p_seats) / 100) * 100)::integer
  FROM public.rides r JOIN public.ride_vehicles v ON v.id = r.vehicle_id, public.ride_feature_flags f,
    LATERAL (SELECT coalesce(min(s.max_passenger_percent), 100) AS each, coalesce(min(s.max_total_percent), 100) AS total
      FROM public.ride_regions s WHERE s.state IN (r.pickup_state, r.destination_state)) g
  WHERE r.id = p_ride_id AND f.id = 1;
$$;

-- 3. Policy acceptance -------------------------------------------------------------------------------------
-- What was shown and confirmed, by whom, when, and for which ride, booking, vehicle or complaint. No address, device or document data.
-- There is no foreign key on purpose: the record has to outlast what it refers to.
CREATE TABLE public.ride_policy_acceptances (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL,
  context TEXT NOT NULL CHECK (context IN ('join', 'driver', 'vehicle', 'publish', 'booking', 'payment', 'complaint')),
  policy_version TEXT NOT NULL, declarations TEXT[] NOT NULL,
  subject_id UUID, result_id UUID,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ride_policy_acceptances_user ON public.ride_policy_acceptances (user_id, context, accepted_at DESC);
ALTER TABLE public.ride_policy_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_policy_acceptances FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.lock_ride_acceptance() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.result_id IS NULL AND to_jsonb(NEW) - 'result_id' = to_jsonb(OLD) - 'result_id' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'AUDIT_LOCKED: History cannot be changed' USING ERRCODE = 'P0001';
END;
$$;
CREATE TRIGGER ride_policy_acceptances_locked BEFORE UPDATE OR DELETE ON public.ride_policy_acceptances FOR EACH ROW EXECUTE FUNCTION private.lock_ride_acceptance();

CREATE FUNCTION private.ride_declarations(p_context TEXT) RETURNS TEXT[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_context
    WHEN 'join' THEN ARRAY['terms', 'privacy', 'limited_service']
    WHEN 'driver' THEN ARRAY['driver_agreement', 'own_journey', 'insurance_duty']
    WHEN 'vehicle' THEN ARRAY['private_vehicle', 'insurance_duty']
    WHEN 'publish' THEN ARRAY['planned_journey', 'cost_share_only']
    WHEN 'booking' THEN ARRAY['passenger_agreement', 'limited_service', 'check_vehicle']
    WHEN 'payment' THEN ARRAY['payment_rules']
    WHEN 'complaint' THEN ARRAY['true_statement'] END $$;

CREATE FUNCTION public.accept_ride_policies(p_context TEXT, p_version TEXT, p_declarations TEXT[], p_subject_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_needed TEXT[] := private.ride_declarations(p_context);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Please sign in again' USING ERRCODE = 'P0001'; END IF;
  IF v_needed IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown agreement' USING ERRCODE = 'P0001'; END IF;
  IF p_version IS DISTINCT FROM (SELECT policy_version FROM public.ride_feature_flags WHERE id = 1) THEN
    RAISE EXCEPTION 'POLICY_CHANGED: Our policies have changed. Reload the page and read them again' USING ERRCODE = 'P0001';
  END IF;
  IF p_declarations IS NULL OR NOT p_declarations @> v_needed THEN
    RAISE EXCEPTION 'POLICY_REQUIRED: Please confirm every point first' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.ride_policy_acceptances WHERE user_id = v_uid AND accepted_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'RATE_LIMITED: Too many requests. Please try again later' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_policy_acceptances (user_id, context, policy_version, declarations, subject_id) VALUES (v_uid, p_context, p_version, v_needed, p_subject_id);
  RETURN jsonb_build_object('context', p_context, 'version', p_version);
END;
$$;

-- The person must have confirmed the current policies for this step within the last hour.
CREATE FUNCTION private.use_ride_acceptance(p_user UUID, p_context TEXT, p_subjects UUID[] DEFAULT NULL, p_result UUID DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id BIGINT;
BEGIN
  SELECT a.id INTO v_id FROM public.ride_policy_acceptances a JOIN public.ride_feature_flags f ON f.id = 1 AND f.policy_version = a.policy_version
    WHERE a.user_id = p_user AND a.context = p_context AND a.result_id IS NULL AND a.accepted_at > now() - interval '1 hour'
      AND (p_subjects IS NULL OR a.subject_id = ANY (p_subjects)) ORDER BY a.id DESC LIMIT 1 FOR UPDATE OF a;
  IF v_id IS NULL THEN RAISE EXCEPTION 'POLICY_REQUIRED: Please read and accept the RideMate policies first. Reload the page if you do not see them' USING ERRCODE = 'P0001'; END IF;
  IF p_result IS NOT NULL THEN UPDATE public.ride_policy_acceptances SET result_id = p_result WHERE id = v_id; END IF;
END;
$$;

CREATE FUNCTION private.need_ride_acceptance() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  CASE TG_ARGV[0]
    WHEN 'join' THEN PERFORM private.use_ride_acceptance(NEW.user_id, 'join', NULL, NEW.id);
    WHEN 'driver' THEN PERFORM private.use_ride_acceptance(NEW.user_id, 'driver');
    WHEN 'vehicle' THEN PERFORM private.use_ride_acceptance(NEW.owner_id, 'vehicle', NULL, NEW.id);
    -- A repeated ride is covered by what the driver confirmed for the ride it repeats.
    WHEN 'publish' THEN PERFORM private.use_ride_acceptance(NEW.rider_id, 'publish', ARRAY(SELECT r.id FROM public.rides r WHERE r.id = NEW.id OR (r.series_id = NEW.series_id AND r.rider_id = NEW.rider_id)));
    WHEN 'booking' THEN PERFORM private.use_ride_acceptance(NEW.passenger_id, 'booking', ARRAY[NEW.ride_id], NEW.id);
    WHEN 'payment' THEN PERFORM private.use_ride_acceptance(NEW.passenger_id, 'payment', ARRAY[NEW.booking_id], NEW.id);
    -- A call for help and a remark about a review never wait for a form.
    WHEN 'complaint' THEN IF NEW.category NOT IN ('sos', 'review') THEN PERFORM private.use_ride_acceptance(NEW.reporter_id, 'complaint', NULL, NEW.id); END IF;
  END CASE;
  RETURN NULL;
END;
$$;
CREATE TRIGGER ride_acceptance AFTER INSERT ON public.ride_members FOR EACH ROW EXECUTE FUNCTION private.need_ride_acceptance('join');
CREATE TRIGGER ride_driver_acceptance AFTER UPDATE OF driver_guidelines_accepted_at ON public.ride_members FOR EACH ROW
  WHEN (NEW.driver_guidelines_accepted_at IS NOT NULL AND OLD.driver_guidelines_accepted_at IS NULL) EXECUTE FUNCTION private.need_ride_acceptance('driver');
CREATE TRIGGER ride_acceptance AFTER INSERT ON public.ride_vehicles FOR EACH ROW EXECUTE FUNCTION private.need_ride_acceptance('vehicle');
CREATE TRIGGER ride_acceptance AFTER UPDATE OF status ON public.rides FOR EACH ROW WHEN (OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED') EXECUTE FUNCTION private.need_ride_acceptance('publish');
CREATE TRIGGER ride_acceptance AFTER INSERT ON public.ride_bookings FOR EACH ROW EXECUTE FUNCTION private.need_ride_acceptance('booking');
CREATE TRIGGER ride_acceptance AFTER INSERT ON public.ride_payments FOR EACH ROW EXECUTE FUNCTION private.need_ride_acceptance('payment');
CREATE TRIGGER ride_acceptance AFTER INSERT ON public.ride_safety_reports FOR EACH ROW EXECUTE FUNCTION private.need_ride_acceptance('complaint');

-- A notice every three months reminds members of the rules (Information Technology Rules, 2021, rule 3).
CREATE FUNCTION private.remind_ride_policies() RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH s AS (INSERT INTO public.ride_notifications (user_id, event_type, title, body, link, dedupe_key)
    SELECT m.user_id, 'POLICY_REMINDER', 'RideMate rules, a reminder', 'If you break the RideMate policies, your account can be restricted or closed. Please read them again.', '/ridemate/policies',
      'policies:' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-Q') FROM public.ride_members m
    WHERE m.membership_status IN ('pending', 'active') AND m.created_at < now() - interval '60 days'
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING 1) SELECT count(*)::integer FROM s $$;

-- 4. Account decisions and appeals ---------------------------------------------------------------------------
CREATE TABLE public.ride_account_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_reference TEXT NOT NULL UNIQUE DEFAULT 'RMA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  action TEXT NOT NULL CHECK (action IN ('warning', 'temporary_restriction', 'publishing_restriction', 'booking_restriction', 'temporary_suspension', 'permanent_suspension', 'vehicle_removal', 'verification_revocation', 'authority_referral')),
  vehicle_id UUID REFERENCES public.ride_vehicles(id), report_id UUID REFERENCES public.ride_safety_reports(id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 1000), -- the member reads this
  evidence TEXT NOT NULL CHECK (length(evidence) BETWEEN 10 AND 2000), -- reviewers only
  created_by UUID NOT NULL REFERENCES auth.users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ, lifted_at TIMESTAMPTZ, lifted_by UUID REFERENCES auth.users(id), lift_reason TEXT,
  CHECK ((action IN ('temporary_restriction', 'temporary_suspension')) <= (ends_at IS NOT NULL)),
  CHECK ((action = 'vehicle_removal') = (vehicle_id IS NOT NULL))
);
CREATE INDEX ride_account_actions_user ON public.ride_account_actions (user_id, created_at DESC);
CREATE TABLE public.ride_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), action_id UUID NOT NULL REFERENCES public.ride_account_actions(id), user_id UUID NOT NULL REFERENCES public.profiles(id),
  details TEXT NOT NULL CHECK (length(details) BETWEEN 20 AND 2000), status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACCEPTED', 'REJECTED')),
  decision_note TEXT, decided_by UUID REFERENCES auth.users(id), decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'OPEN' OR length(decision_note) >= 10)
);
CREATE UNIQUE INDEX ride_appeals_one_open ON public.ride_appeals (action_id) WHERE status = 'OPEN';
ALTER TABLE public.ride_account_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_appeals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_account_actions, public.ride_appeals FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.ride_restricted(p_user UUID, p_kind TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_account_actions WHERE user_id = p_user AND action IN ('temporary_restriction', p_kind) AND lifted_at IS NULL AND (ends_at IS NULL OR ends_at > now())) $$;

-- Restrictions, and at most 14 rides in any 7 days: a member who drives more than that is not sharing journeys of their own.
CREATE FUNCTION private.guard_ride_use() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'rides' THEN
    IF private.ride_restricted(NEW.rider_id, 'publishing_restriction') THEN
      RAISE EXCEPTION 'RESTRICTED: You cannot offer rides at the moment. Read the reason in the Safety Centre' USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT max(n) FROM (SELECT count(*) OVER (ORDER BY d RANGE BETWEEN CURRENT ROW AND interval '6 days 23:59:59' FOLLOWING) AS n FROM (
        SELECT NEW.departure_at AS d UNION ALL SELECT r.departure_at FROM public.rides r WHERE r.rider_id = NEW.rider_id AND r.id <> NEW.id AND r.status NOT IN ('DRAFT', 'CANCELLED')
          AND r.departure_at > NEW.departure_at - interval '7 days' AND r.departure_at < NEW.departure_at + interval '7 days') t) w) > 14 THEN
      RAISE EXCEPTION 'TOO_MANY_RIDES: You can offer at most 14 rides in 7 days. RideMate is for journeys you make anyway' USING ERRCODE = 'P0001';
    END IF;
  ELSIF private.ride_restricted(NEW.passenger_id, 'booking_restriction') THEN
    RAISE EXCEPTION 'RESTRICTED: You cannot book or request rides at the moment. Read the reason in the Safety Centre' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ride_use_guard BEFORE UPDATE OF status ON public.rides FOR EACH ROW WHEN (OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED') EXECUTE FUNCTION private.guard_ride_use();
CREATE TRIGGER ride_use_guard BEFORE INSERT ON public.ride_bookings FOR EACH ROW EXECUTE FUNCTION private.guard_ride_use();
CREATE TRIGGER ride_use_guard BEFORE INSERT ON public.ride_passenger_requests FOR EACH ROW EXECUTE FUNCTION private.guard_ride_use();

CREATE FUNCTION private.end_ride_suspension(p_user UUID, p_reason TEXT) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_new TEXT := CASE WHEN private.ride_missing(p_user, private.ist_today(), ARRAY['member'], NULL, 'membership') = '{}' THEN 'active' ELSE 'pending' END;
BEGIN
  UPDATE public.ride_members SET membership_status = v_new, suspended_at = NULL, suspension_reason = NULL, updated_at = now() WHERE user_id = p_user AND membership_status = 'suspended';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM private.ride_audit(p_user, 'REINSTATE_MEMBER', 'ride_members', p_user, 'membership', 'suspended', v_new, p_reason);
  RETURN v_new;
END;
$$;
CREATE OR REPLACE FUNCTION public.reinstate_ride_member(p_user_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_new TEXT;
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason' USING ERRCODE = 'P0001'; END IF;
  v_new := private.end_ride_suspension(p_user_id, p_reason);
  IF v_new IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Suspended member not found' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_account_actions SET lifted_at = now(), lifted_by = v_admin, lift_reason = trim(p_reason)
    WHERE user_id = p_user_id AND action IN ('temporary_suspension', 'permanent_suspension') AND lifted_at IS NULL;
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', v_new);
END;
$$;

CREATE FUNCTION public.take_ride_account_action(p_user_id UUID, p_action TEXT, p_reason TEXT, p_evidence TEXT, p_days INTEGER DEFAULT NULL, p_vehicle_id UUID DEFAULT NULL, p_report_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_a public.ride_account_actions%ROWTYPE; v_doc UUID; v_n INTEGER := 0; v_status TEXT;
BEGIN
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN: You cannot decide about your own account' USING ERRCODE = 'P0001'; END IF;
  SELECT membership_status INTO v_status FROM public.ride_members WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Member not found' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_reason, ''))) NOT BETWEEN 10 AND 1000 OR length(trim(coalesce(p_evidence, ''))) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason for the member and the evidence you relied on (at least 10 characters each)' USING ERRCODE = 'P0001';
  END IF;
  IF p_days IS NOT NULL AND p_days NOT BETWEEN 1 AND 365 OR p_action IN ('temporary_restriction', 'temporary_suspension') AND p_days IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Choose 1 to 365 days' USING ERRCODE = 'P0001';
  END IF;
  IF p_action = 'vehicle_removal' AND NOT EXISTS (SELECT 1 FROM public.ride_vehicles WHERE id = p_vehicle_id AND owner_id = p_user_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Choose one of this member''s vehicles' USING ERRCODE = 'P0001';
  END IF;
  IF p_report_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ride_safety_reports WHERE id = p_report_id AND p_user_id IN (reported_id, reporter_id)) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This complaint is not about this member' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_account_actions (user_id, action, vehicle_id, report_id, reason, evidence, created_by, ends_at)
  VALUES (p_user_id, p_action, CASE WHEN p_action = 'vehicle_removal' THEN p_vehicle_id END, p_report_id, trim(p_reason), trim(p_evidence), v_admin,
    CASE WHEN p_action IN ('temporary_restriction', 'publishing_restriction', 'booking_restriction', 'temporary_suspension') THEN now() + make_interval(days => p_days) END)
  RETURNING * INTO v_a;
  IF p_action IN ('temporary_suspension', 'permanent_suspension') THEN
    -- A longer decision may follow a shorter one while the member is already suspended.
    IF v_status = 'suspended' THEN
      UPDATE public.ride_account_actions SET lifted_at = now(), lifted_by = v_admin, lift_reason = 'Replaced by ' || v_a.action_reference
        WHERE user_id = p_user_id AND id <> v_a.id AND action IN ('temporary_suspension', 'permanent_suspension') AND lifted_at IS NULL;
      UPDATE public.ride_members SET suspension_reason = trim(p_reason), updated_at = now() WHERE user_id = p_user_id;
    ELSE PERFORM public.suspend_ride_member(p_user_id, p_reason); END IF;
  ELSIF p_action = 'vehicle_removal' THEN
    IF (SELECT verification_status FROM public.ride_vehicles WHERE id = p_vehicle_id) <> 'suspended' THEN PERFORM public.review_ride_vehicle(p_vehicle_id, 'suspended', p_reason); END IF;
  ELSIF p_action = 'verification_revocation' THEN
    FOR v_doc IN SELECT id FROM public.ride_documents WHERE owner_id = p_user_id AND vehicle_id IS NULL AND doc_category IN ('identity_age', 'driving_licence') AND status = 'approved' LOOP
      PERFORM public.review_ride_document(v_doc, 'suspended', p_reason); v_n := v_n + 1;
    END LOOP;
    IF v_n = 0 THEN RAISE EXCEPTION 'INVALID_STATUS: This member has no approved identity or licence document' USING ERRCODE = 'P0001'; END IF;
  END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'ACCOUNT_ACTION', v_a.action_reference, jsonb_build_object('user_id', p_user_id, 'action', p_action, 'reason', v_a.reason, 'ends_at', v_a.ends_at, 'report_id', p_report_id));
  -- The member is not told about a referral: that is for the authority to do.
  IF p_action <> 'authority_referral' THEN
    PERFORM private.ride_notify(p_user_id, 'ACCOUNT_DECISION', 'A decision about your account', 'Read the reason. You can ask us to look at it again.', '/customer/ridemate/safety#decisions', 'action:' || v_a.id);
  END IF;
  RETURN jsonb_build_object('action_id', v_a.id, 'action_reference', v_a.action_reference, 'ends_at', v_a.ends_at);
END;
$$;

CREATE FUNCTION private.lift_ride_action(p_id UUID, p_by UUID, p_reason TEXT) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_a public.ride_account_actions%ROWTYPE;
BEGIN
  UPDATE public.ride_account_actions SET lifted_at = now(), lifted_by = p_by, lift_reason = trim(p_reason) WHERE id = p_id AND lifted_at IS NULL RETURNING * INTO v_a;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATUS: This decision has already ended' USING ERRCODE = 'P0001'; END IF;
  IF v_a.action IN ('temporary_suspension', 'permanent_suspension') THEN PERFORM private.end_ride_suspension(v_a.user_id, p_reason); END IF;
  IF p_by IS NOT NULL THEN
    INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (p_by, 'LIFT_ACCOUNT_ACTION', v_a.action_reference, jsonb_build_object('user_id', v_a.user_id, 'reason', trim(p_reason)));
  END IF;
  IF v_a.action <> 'authority_referral' THEN
    PERFORM private.ride_notify(v_a.user_id, 'ACCOUNT_DECISION', 'A decision about your account has ended',
      CASE WHEN v_a.action IN ('vehicle_removal', 'verification_revocation') THEN 'Open your verification page: a document or vehicle has to be checked again.' ELSE 'You can use RideMate as before.' END,
      '/customer/ridemate/safety#decisions', 'lifted:' || v_a.id);
  END IF;
END;
$$;
CREATE FUNCTION public.lift_ride_account_action(p_action_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 10 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason (at least 10 characters)' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.lift_ride_action(p_action_id, v_admin, p_reason);
  RETURN jsonb_build_object('action_id', p_action_id, 'lifted', true);
END;
$$;
-- Temporary suspensions end by themselves. Restrictions need no job: they are read with their end date.
CREATE FUNCTION private.end_ride_account_actions() RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID; v_n INTEGER := 0;
BEGIN
  FOR v_id IN SELECT id FROM public.ride_account_actions WHERE action = 'temporary_suspension' AND lifted_at IS NULL AND ends_at <= now() ORDER BY ends_at LIMIT 200 LOOP
    PERFORM private.lift_ride_action(v_id, NULL, 'The time has passed'); v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

CREATE FUNCTION public.get_my_ride_account_actions() RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', a.id, 'action_reference', a.action_reference, 'action', a.action, 'reason', a.reason, 'created_at', a.created_at, 'ends_at', a.ends_at, 'lifted_at', a.lifted_at,
      'vehicle', (SELECT v.manufacturer || ' ' || v.model FROM public.ride_vehicles v WHERE v.id = a.vehicle_id),
      'appeal', (SELECT jsonb_build_object('status', p.status, 'note', p.decision_note, 'created_at', p.created_at) FROM public.ride_appeals p WHERE p.action_id = a.id ORDER BY p.created_at DESC LIMIT 1))
  FROM public.ride_account_actions a WHERE a.user_id = auth.uid() AND a.action <> 'authority_referral' ORDER BY a.created_at DESC LIMIT 20 $$;

CREATE FUNCTION public.submit_ride_appeal(p_action_id UUID, p_details TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_a public.ride_account_actions%ROWTYPE;
BEGIN
  SELECT * INTO v_a FROM public.ride_account_actions WHERE id = p_action_id AND user_id = v_uid AND action <> 'authority_referral' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Decision not found' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_details, ''))) NOT BETWEEN 20 AND 2000 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Tell us what is wrong, in at least 20 characters' USING ERRCODE = 'P0001'; END IF;
  IF v_a.lifted_at IS NOT NULL THEN RAISE EXCEPTION 'INVALID_STATUS: This decision has already ended' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.ride_appeals WHERE action_id = p_action_id AND status = 'OPEN') THEN RAISE EXCEPTION 'ALREADY_OPEN: We are already looking at it again' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ride_appeals WHERE action_id = p_action_id) >= 3 THEN RAISE EXCEPTION 'LIMIT_REACHED: We have looked at this decision three times' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_appeals (action_id, user_id, details) VALUES (p_action_id, v_uid, trim(p_details));
  RETURN jsonb_build_object('action_reference', v_a.action_reference, 'status', 'OPEN');
END;
$$;
CREATE FUNCTION public.decide_ride_appeal(p_appeal_id UUID, p_accept BOOLEAN, p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_p public.ride_appeals%ROWTYPE; v_a public.ride_account_actions%ROWTYPE;
BEGIN
  IF p_accept IS NULL OR length(trim(coalesce(p_note, ''))) < 10 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write a reason for the member (at least 10 characters)' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_p FROM public.ride_appeals WHERE id = p_appeal_id AND status = 'OPEN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Open appeal not found' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_a FROM public.ride_account_actions WHERE id = v_p.action_id;
  IF v_a.created_by = v_admin AND (SELECT count(*) FROM public.ride_reviewers WHERE is_active AND revoked_at IS NULL) > 1 THEN
    RAISE EXCEPTION 'FORBIDDEN: Someone else has to look at your decision again' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_appeals SET status = CASE WHEN p_accept THEN 'ACCEPTED' ELSE 'REJECTED' END, decision_note = trim(p_note), decided_by = v_admin, decided_at = now() WHERE id = p_appeal_id;
  IF p_accept AND v_a.lifted_at IS NULL THEN PERFORM private.lift_ride_action(v_a.id, v_admin, p_note); END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'DECIDE_APPEAL', v_a.action_reference, jsonb_build_object('accepted', p_accept, 'note', trim(p_note)));
  PERFORM private.ride_notify(v_p.user_id, 'ACCOUNT_DECISION', 'We looked at your account again', CASE WHEN p_accept THEN 'The decision was changed.' ELSE 'The decision stays. Read why.' END, '/customer/ridemate/safety#decisions', 'appeal:' || p_appeal_id);
  RETURN jsonb_build_object('appeal_id', p_appeal_id, 'accepted', p_accept);
END;
$$;
-- p_user_id: everything about one member. Without it: open appeals of everyone.
CREATE FUNCTION public.get_ride_account_actions(p_user_id UUID DEFAULT NULL, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT to_jsonb(a) - 'created_by' - 'lifted_by' || jsonb_build_object('member', m.display_name, 'by', w.full_name,
      'vehicle', (SELECT v.manufacturer || ' ' || v.model || ' ' || v.registration_number FROM public.ride_vehicles v WHERE v.id = a.vehicle_id),
      'report_reference', (SELECT s.report_reference FROM public.ride_safety_reports s WHERE s.id = a.report_id),
      'active', a.lifted_at IS NULL AND (a.ends_at IS NULL OR a.ends_at > now()) AND a.action NOT IN ('warning', 'authority_referral'),
      'appeals', (SELECT coalesce(jsonb_agg(to_jsonb(p) - 'user_id' - 'decided_by' ORDER BY p.created_at DESC), '[]'::jsonb) FROM public.ride_appeals p WHERE p.action_id = a.id))
    FROM public.ride_account_actions a LEFT JOIN public.ride_members m ON m.user_id = a.user_id LEFT JOIN public.profiles w ON w.id = a.created_by
    WHERE CASE WHEN p_user_id IS NULL THEN EXISTS (SELECT 1 FROM public.ride_appeals p WHERE p.action_id = a.id AND p.status = 'OPEN') ELSE a.user_id = p_user_id END
    ORDER BY a.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;
CREATE FUNCTION public.get_ride_policy_acceptances(p_user_id UUID) RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT to_jsonb(a) - 'user_id' || jsonb_build_object('reference', coalesce(
      (SELECT b.booking_reference FROM public.ride_bookings b WHERE b.id = CASE a.context WHEN 'booking' THEN a.result_id WHEN 'payment' THEN a.subject_id END),
      (SELECT r.ride_reference FROM public.rides r WHERE a.context = 'publish' AND r.id = a.subject_id), (SELECT s.report_reference FROM public.ride_safety_reports s WHERE a.context = 'complaint' AND s.id = a.result_id)))
    FROM public.ride_policy_acceptances a WHERE a.user_id = p_user_id ORDER BY a.id DESC LIMIT 50;
END;
$$;

-- 5. Complaints ----------------------------------------------------------------------------------------------
ALTER TABLE public.ride_safety_reports DROP CONSTRAINT ride_safety_reports_category_check;
ALTER TABLE public.ride_safety_reports ADD CONSTRAINT ride_safety_reports_category_check CHECK (category IN ('sos', 'review', 'dispute', 'fraud', 'fake_profile', 'fake_documents',
  'driver_misconduct', 'passenger_misconduct', 'harassment', 'threats', 'unsafe_driving', 'extra_charges', 'cancellation', 'payment_dispute', 'theft', 'lost_belongings', 'accident', 'wrong_vehicle', 'commercial_misuse', 'no_show', 'other'));
-- Acknowledge within 24 hours and decide within 7 days. This is the strictest of the periods in the IT Rules, 2021 and the Consumer Protection (E-Commerce) Rules, 2020.
ALTER TABLE public.ride_safety_reports
  ADD COLUMN acknowledged_at TIMESTAMPTZ, ADD COLUMN outcome TEXT CHECK (length(outcome) <= 1000), ADD COLUMN closed_at TIMESTAMPTZ,
  ADD COLUMN acknowledge_by TIMESTAMPTZ GENERATED ALWAYS AS ((created_at AT TIME ZONE 'UTC' + interval '24 hours') AT TIME ZONE 'UTC') STORED,
  ADD COLUMN decide_by TIMESTAMPTZ GENERATED ALWAYS AS ((created_at AT TIME ZONE 'UTC' + interval '7 days') AT TIME ZONE 'UTC') STORED;

CREATE FUNCTION private.ride_report_serious(p_category TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT p_category IN ('sos', 'accident', 'threats', 'harassment', 'theft', 'unsafe_driving') $$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('ridemate-evidence', 'ridemate-evidence', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) ON CONFLICT (id) DO NOTHING;
CREATE TABLE public.ride_report_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), report_id UUID NOT NULL REFERENCES public.ride_safety_reports(id), uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  file_path TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 5242880), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ride_report_evidence_report ON public.ride_report_evidence (report_id);
ALTER TABLE public.ride_report_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_report_evidence FROM PUBLIC, anon, authenticated;

-- Asked by the upload function before it stores anything, and again when the file is recorded.
CREATE FUNCTION private.check_ride_evidence(p_user UUID, p_report_id UUID) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.ride_safety_reports WHERE id = p_report_id AND reporter_id = p_user AND status IN ('OPEN', 'IN_REVIEW') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Open complaint not found' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.ride_report_evidence WHERE report_id = p_report_id) >= 5 THEN RAISE EXCEPTION 'LIMIT_REACHED: You can add at most 5 files' USING ERRCODE = 'P0001'; END IF;
END;
$$;
CREATE FUNCTION public.check_ride_evidence(p_report_id UUID) RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT private.check_ride_evidence(auth.uid(), p_report_id) $$;
CREATE FUNCTION public.save_ride_evidence(p_user UUID, p_report_id UUID, p_path TEXT, p_mime TEXT, p_size INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID;
BEGIN
  PERFORM private.check_ride_evidence(p_user, p_report_id);
  INSERT INTO public.ride_report_evidence (report_id, uploaded_by, file_path, mime_type, file_size) VALUES (p_report_id, p_user, p_path, p_mime, p_size) RETURNING id INTO v_id;
  RETURN jsonb_build_object('evidence_id', v_id);
END;
$$;
-- Only reviewers open evidence, and each time is recorded. The person who sent it knows what they sent.
CREATE FUNCTION public.open_ride_evidence(p_evidence_id UUID) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_path TEXT; v_ref TEXT;
BEGIN
  SELECT e.file_path, s.report_reference INTO v_path, v_ref FROM public.ride_report_evidence e JOIN public.ride_safety_reports s ON s.id = e.report_id WHERE e.id = p_evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: File not found' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'OPEN_EVIDENCE', v_ref, jsonb_build_object('evidence_id', p_evidence_id));
  RETURN v_path;
END;
$$;

DROP FUNCTION public.update_ride_report(UUID, TEXT, TEXT);
CREATE FUNCTION public.update_ride_report(p_report_id UUID, p_status TEXT, p_note TEXT, p_outcome TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_s public.ride_safety_reports%ROWTYPE; v_closed BOOLEAN := p_status IN ('RESOLVED', 'DISMISSED');
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('IN_REVIEW', 'RESOLVED', 'DISMISSED') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown status' USING ERRCODE = 'P0001'; END IF;
  IF v_closed AND length(trim(coalesce(p_note, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Resolution note required' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_safety_reports SET status = p_status, resolution_note = coalesce(nullif(trim(p_note), ''), resolution_note), outcome = coalesce(nullif(trim(p_outcome), ''), outcome),
    acknowledged_at = coalesce(acknowledged_at, now()), closed_at = CASE WHEN v_closed THEN now() END, handled_by = v_admin, updated_at = now() WHERE id = p_report_id RETURNING * INTO v_s;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'UPDATE_REPORT', v_s.report_reference, jsonb_build_object('status', p_status, 'note', trim(p_note), 'outcome', trim(p_outcome)));
  PERFORM private.ride_notify(v_s.reporter_id, 'REPORT_UPDATE', CASE WHEN v_closed THEN 'Your complaint is closed' ELSE 'We are looking at your complaint' END,
    'Complaint ' || v_s.report_reference || CASE WHEN v_closed THEN '. Open the Safety Centre to read the result.' ELSE ' is being checked by our team.' END, '/customer/ridemate/safety#complaints', 'report:' || p_report_id || ':' || p_status);
  RETURN jsonb_build_object('report_id', p_report_id, 'status', p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_admin_reports(p_open_only BOOLEAN DEFAULT true, p_offset INTEGER DEFAULT 0)
RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', s.id, 'report_reference', s.report_reference, 'category', s.category, 'details', s.details,
      'status', s.status, 'resolution_note', s.resolution_note, 'outcome', s.outcome, 'created_at', s.created_at, 'acknowledged_at', s.acknowledged_at, 'acknowledge_by', s.acknowledge_by, 'decide_by', s.decide_by,
      'serious', private.ride_report_serious(s.category), 'reporter', a.display_name, 'reporter_id', s.reporter_id,
      'reported', z.display_name, 'reported_id', s.reported_id, 'booking_reference', b.booking_reference, 'booking_status', b.status,
      'evidence', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'mime_type', e.mime_type, 'created_at', e.created_at) ORDER BY e.created_at), '[]'::jsonb) FROM public.ride_report_evidence e WHERE e.report_id = s.id))
    FROM public.ride_safety_reports s LEFT JOIN public.ride_members a ON a.user_id = s.reporter_id
    LEFT JOIN public.ride_members z ON z.user_id = s.reported_id LEFT JOIN public.ride_bookings b ON b.id = s.booking_id
    WHERE NOT p_open_only OR s.status IN ('OPEN', 'IN_REVIEW')
    ORDER BY (s.category = 'sos') DESC, private.ride_report_serious(s.category) DESC, CASE WHEN p_open_only THEN s.decide_by END, s.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

-- 6. Insurance: a file that was sent, a file that a person read, and cover that the insurer confirmed are three different things ---------
CREATE TABLE public.ride_insurance_confirmations (
  document_id UUID PRIMARY KEY REFERENCES public.ride_documents(id) ON DELETE CASCADE,
  confirmed BOOLEAN NOT NULL, passengers_covered BOOLEAN, source TEXT NOT NULL CHECK (length(source) BETWEEN 10 AND 500),
  confirmed_by UUID NOT NULL REFERENCES auth.users(id), confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.ride_insurance_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_insurance_confirmations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.ride_insurance_status(p_vehicle_id UUID) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT jsonb_build_object('document_id', d.id, 'document', CASE WHEN d.status = 'approved' AND d.expires_at >= private.ist_today() THEN 'reviewed' WHEN d.status IN ('pending', 'under_review') THEN 'submitted' ELSE 'not_valid' END,
      'cover', CASE WHEN c.confirmed AND d.status = 'approved' THEN 'confirmed' ELSE 'not_confirmed' END, 'passengers', CASE WHEN c.confirmed AND d.status = 'approved' THEN c.passengers_covered END)
    FROM public.ride_documents d LEFT JOIN public.ride_insurance_confirmations c ON c.document_id = d.id
    WHERE d.vehicle_id = p_vehicle_id AND d.doc_category = 'insurance' AND d.status <> 'replaced' AND d.side IS DISTINCT FROM 'extra'
    ORDER BY (d.status = 'approved') DESC, d.created_at DESC LIMIT 1), '{"document": "none", "cover": "not_confirmed"}'::jsonb) $$;

CREATE FUNCTION public.confirm_ride_insurance(p_document_id UUID, p_confirmed BOOLEAN, p_passengers BOOLEAN, p_source TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_d public.ride_documents%ROWTYPE;
BEGIN
  SELECT * INTO v_d FROM public.ride_documents WHERE id = p_document_id AND doc_category = 'insurance' AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Approved insurance document not found' USING ERRCODE = 'P0001'; END IF;
  IF v_d.owner_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF p_confirmed IS NULL OR length(trim(coalesce(p_source, ''))) < 10 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write who at the insurer answered, how and when (at least 10 characters)' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_insurance_confirmations (document_id, confirmed, passengers_covered, source, confirmed_by) VALUES (p_document_id, p_confirmed, CASE WHEN p_confirmed THEN p_passengers END, trim(p_source), v_admin)
    ON CONFLICT (document_id) DO UPDATE SET confirmed = EXCLUDED.confirmed, passengers_covered = EXCLUDED.passengers_covered, source = EXCLUDED.source, confirmed_by = EXCLUDED.confirmed_by, confirmed_at = now();
  PERFORM private.ride_audit(v_d.owner_id, 'CONFIRM_INSURANCE', 'ride_documents', p_document_id, 'insurance', NULL, CASE WHEN p_confirmed THEN 'confirmed' ELSE 'not_confirmed' END, p_source);
  RETURN private.ride_insurance_status(v_d.vehicle_id);
END;
$$;
CREATE FUNCTION public.get_ride_admin_insurance(p_user_id UUID) RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT private.ride_insurance_status(v.id) || jsonb_build_object('vehicle_id', v.id) || coalesce((SELECT jsonb_build_object('source', c.source, 'confirmed_at', c.confirmed_at)
      FROM public.ride_insurance_confirmations c WHERE c.document_id = (private.ride_insurance_status(v.id)->>'document_id')::uuid), '{}'::jsonb)
    FROM public.ride_vehicles v WHERE v.owner_id = p_user_id AND v.is_active;
END;
$$;

-- 7. RideMate Fraud Assistance: voluntary, from the platform's own money, separate from refunds and driver settlements ---------------
-- No money moves here. A person pays outside the app and records the reference.
CREATE TABLE public.ride_fraud_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), claim_reference TEXT NOT NULL UNIQUE DEFAULT 'RMF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  report_id UUID NOT NULL UNIQUE REFERENCES public.ride_safety_reports(id), booking_id UUID NOT NULL REFERENCES public.ride_bookings(id),
  claimant_id UUID NOT NULL REFERENCES public.profiles(id), reported_id UUID REFERENCES public.profiles(id),
  claimed_paise INTEGER NOT NULL CHECK (claimed_paise BETWEEN 100 AND 100000000), statement TEXT NOT NULL CHECK (length(statement) BETWEEN 20 AND 2000), police_reference TEXT CHECK (length(police_reference) <= 100),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'PAID')),
  verified_paise INTEGER CHECK (verified_paise >= 0), recovered_paise INTEGER CHECK (recovered_paise >= 0), approved_paise INTEGER,
  reason_code TEXT CHECK (reason_code IN ('fabricated', 'duplicate', 'collusion', 'unsupported', 'unrelated', 'recovered', 'misuse', 'other')), decision_reason TEXT,
  decided_by UUID REFERENCES auth.users(id), decided_at TIMESTAMPTZ, payment_reference TEXT UNIQUE, paid_by UUID REFERENCES auth.users(id), paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, claimant_id), -- one claim for one incident
  CHECK (status NOT IN ('APPROVED', 'PAID') OR (approved_paise > 0 AND approved_paise <= least(100000, verified_paise - recovered_paise) AND decided_by IS NOT NULL)),
  CHECK (status <> 'REJECTED' OR (reason_code IS NOT NULL AND length(decision_reason) >= 10 AND decided_by IS NOT NULL)),
  CHECK ((status = 'PAID') = (payment_reference IS NOT NULL AND paid_by IS NOT NULL AND paid_at IS NOT NULL))
);
ALTER TABLE public.ride_fraud_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_fraud_claims FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.submit_ride_fraud_claim(p_report_id UUID, p_claimed_paise INTEGER, p_statement TEXT, p_police_reference TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_s public.ride_safety_reports%ROWTYPE; v_ref TEXT;
BEGIN
  PERFORM private.require_ride_flag('fraud_assistance_enabled');
  SELECT * INTO v_s FROM public.ride_safety_reports WHERE id = p_report_id AND reporter_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Complaint not found' USING ERRCODE = 'P0001'; END IF;
  IF v_s.booking_id IS NULL OR v_s.category NOT IN ('fraud', 'fake_profile', 'fake_documents', 'extra_charges', 'payment_dispute') THEN
    RAISE EXCEPTION 'NOT_ELIGIBLE: Assistance can only be asked for with a fraud complaint about a RideMate booking' USING ERRCODE = 'P0001';
  END IF;
  IF p_claimed_paise IS NULL OR p_claimed_paise NOT BETWEEN 100 AND 100000000 OR length(trim(coalesce(p_statement, ''))) NOT BETWEEN 20 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter the amount you lost and how it happened (at least 20 characters)' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ride_fraud_claims WHERE report_id = p_report_id OR (booking_id = v_s.booking_id AND claimant_id = v_uid)) THEN
    RAISE EXCEPTION 'DUPLICATE_CLAIM: You have already asked for assistance for this booking' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_fraud_claims (report_id, booking_id, claimant_id, reported_id, claimed_paise, statement, police_reference)
  VALUES (p_report_id, v_s.booking_id, v_uid, v_s.reported_id, p_claimed_paise, trim(p_statement), nullif(trim(p_police_reference), '')) RETURNING claim_reference INTO v_ref;
  RETURN jsonb_build_object('claim_reference', v_ref);
END;
$$;

CREATE FUNCTION public.decide_ride_fraud_claim(p_claim_id UUID, p_approve BOOLEAN, p_verified_paise INTEGER, p_recovered_paise INTEGER, p_approved_paise INTEGER, p_reason_code TEXT, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_c public.ride_fraud_claims%ROWTYPE; v_max INTEGER := greatest(0, least(100000, coalesce(p_verified_paise, 0) - coalesce(p_recovered_paise, 0)));
BEGIN
  SELECT * INTO v_c FROM public.ride_fraud_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Claim not found' USING ERRCODE = 'P0001'; END IF;
  IF v_c.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'INVALID_STATUS: This claim is already decided' USING ERRCODE = 'P0001'; END IF;
  IF v_admin IN (v_c.claimant_id, v_c.reported_id) THEN RAISE EXCEPTION 'FORBIDDEN: You cannot decide about your own claim' USING ERRCODE = 'P0001'; END IF;
  IF p_approve IS NULL OR length(trim(coalesce(p_reason, ''))) < 10 OR (NOT p_approve AND p_reason_code IS NULL) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Every decision needs a reason (at least 10 characters)' USING ERRCODE = 'P0001';
  END IF;
  IF p_approve THEN
    PERFORM private.require_ride_flag('fraud_assistance_enabled');
    IF p_verified_paise IS NULL OR p_recovered_paise IS NULL OR p_recovered_paise < 0 OR p_approved_paise IS NULL OR p_approved_paise < 1 OR p_approved_paise > v_max THEN
      RAISE EXCEPTION 'ABOVE_MAXIMUM: At most ₹% can be approved: the smaller of ₹1,000 and the checked loss that was not recovered', to_char(v_max / 100.0, 'FM999990.00') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.ride_fraud_claims SET status = CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END, verified_paise = p_verified_paise, recovered_paise = p_recovered_paise,
    approved_paise = CASE WHEN p_approve THEN p_approved_paise END, reason_code = CASE WHEN p_approve THEN NULL ELSE p_reason_code END, decision_reason = trim(p_reason), decided_by = v_admin, decided_at = now() WHERE id = p_claim_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'DECIDE_FRAUD_CLAIM', v_c.claim_reference,
    jsonb_build_object('approved', p_approve, 'verified_paise', p_verified_paise, 'recovered_paise', p_recovered_paise, 'approved_paise', p_approved_paise, 'reason_code', p_reason_code, 'reason', trim(p_reason)));
  PERFORM private.ride_notify(v_c.claimant_id, 'FRAUD_CLAIM', 'A decision about your request for assistance', 'Request ' || v_c.claim_reference || ' was decided. Open the Safety Centre to read it.', '/customer/ridemate/safety#complaints', 'claim:' || p_claim_id);
  RETURN jsonb_build_object('claim_id', p_claim_id, 'approved', p_approve);
END;
$$;

CREATE FUNCTION public.mark_ride_fraud_claim_paid(p_claim_id UUID, p_payment_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_c public.ride_fraud_claims%ROWTYPE;
BEGIN
  PERFORM private.require_ride_flag('fraud_assistance_enabled');
  IF length(trim(coalesce(p_payment_reference, ''))) NOT BETWEEN 6 AND 60 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the payment reference' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_c FROM public.ride_fraud_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND OR v_c.status <> 'APPROVED' THEN RAISE EXCEPTION 'INVALID_STATUS: Only an approved claim can be paid, once' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.ride_fraud_claims WHERE payment_reference = trim(p_payment_reference)) THEN RAISE EXCEPTION 'ALREADY_USED: This payment reference belongs to another claim' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_fraud_claims SET status = 'PAID', payment_reference = trim(p_payment_reference), paid_by = v_admin, paid_at = now() WHERE id = p_claim_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'PAY_FRAUD_CLAIM', v_c.claim_reference, jsonb_build_object('approved_paise', v_c.approved_paise, 'payment_reference', trim(p_payment_reference)));
  RETURN jsonb_build_object('claim_id', p_claim_id, 'status', 'PAID');
END;
$$;

CREATE FUNCTION public.get_ride_fraud_claims(p_status TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0) RETURNS SETOF JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT to_jsonb(c) - 'decided_by' - 'paid_by' || jsonb_build_object('report_reference', s.report_reference, 'booking_reference', b.booking_reference, 'claimant', a.display_name, 'reported', z.display_name,
      'remaining_paise', greatest(0, c.verified_paise - c.recovered_paise), 'maximum_paise', greatest(0, least(100000, c.verified_paise - c.recovered_paise)), 'decided_by', w.full_name,
      'payment', (SELECT jsonb_build_object('state', p.state, 'amount_paise', p.amount_paise, 'refunded_paise', p.refunded_paise) FROM public.ride_payments p WHERE p.booking_id = c.booking_id),
      'evidence', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'mime_type', e.mime_type) ORDER BY e.created_at), '[]'::jsonb) FROM public.ride_report_evidence e WHERE e.report_id = c.report_id),
      'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('action', h.action, 'details', h.details, 'created_at', h.created_at) ORDER BY h.created_at), '[]'::jsonb) FROM public.ride_admin_audit h WHERE h.target = c.claim_reference))
    FROM public.ride_fraud_claims c JOIN public.ride_safety_reports s ON s.id = c.report_id JOIN public.ride_bookings b ON b.id = c.booking_id
    LEFT JOIN public.ride_members a ON a.user_id = c.claimant_id LEFT JOIN public.ride_members z ON z.user_id = c.reported_id LEFT JOIN public.profiles w ON w.id = c.decided_by
    WHERE p_status IS NULL OR c.status = p_status ORDER BY (c.status = 'SUBMITTED') DESC, c.created_at DESC LIMIT 30 OFFSET greatest(0, p_offset);
END;
$$;

-- Complaints also return their id, so evidence can be added. Ride details say what is known about the insurance.
CREATE OR REPLACE FUNCTION public.get_my_ride_reports() RETURNS SETOF JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', s.id, 'report_reference', s.report_reference, 'category', s.category, 'status', s.status, 'created_at', s.created_at, 'details', s.details, 'outcome', s.outcome,
      'decide_by', s.decide_by, 'closed_at', s.closed_at, 'booking_reference', (SELECT b.booking_reference FROM public.ride_bookings b WHERE b.id = s.booking_id),
      'files', (SELECT count(*) FROM public.ride_report_evidence e WHERE e.report_id = s.id),
      'claim', (SELECT jsonb_build_object('claim_reference', c.claim_reference, 'status', c.status, 'reason', c.decision_reason, 'approved_paise', c.approved_paise) FROM public.ride_fraud_claims c WHERE c.report_id = s.id))
  FROM public.ride_safety_reports s WHERE s.reporter_id = auth.uid() ORDER BY s.created_at DESC LIMIT 20;
$$;
CREATE OR REPLACE FUNCTION public.submit_ride_report(p_category text, p_details text, p_booking_id uuid DEFAULT NULL::uuid, p_block boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid UUID := auth.uid(); v_other UUID; v_ref TEXT; v_id UUID;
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
  VALUES (v_uid, v_other, p_booking_id, p_category, trim(p_details)) RETURNING id, report_reference INTO v_id, v_ref;
  IF p_block AND v_other IS NOT NULL THEN
    INSERT INTO public.ride_blocks (blocker_id, blocked_id) VALUES (v_uid, v_other) ON CONFLICT DO NOTHING;
  END IF;
  IF private.ride_report_serious(p_category) THEN
    PERFORM private.tell_ride_reviewers('Serious complaint', 'Complaint ' || v_ref || ' needs a person now.', '/admin/ridemate?section=reports', 'serious:' || v_id);
  END IF;
  RETURN jsonb_build_object('report_id', v_id, 'report_reference', v_ref);
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_ride_details(p_ride_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'insurance', private.ride_insurance_status(v_r.vehicle_id) - 'document_id',
    'driver', private.ride_public_person(v_r.rider_id)
  );
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_ride_review_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'appeals', (SELECT count(*) FROM public.ride_appeals WHERE status = 'OPEN'), 'claims', (SELECT count(*) FROM public.ride_fraud_claims WHERE status IN ('SUBMITTED', 'APPROVED')),
      'reports', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW')), 'urgent', (SELECT count(*) FROM public.ride_safety_reports WHERE status IN ('OPEN', 'IN_REVIEW') AND category = 'sos'), 'rides', (SELECT count(*) FROM public.rides WHERE needs_review AND status IN ('PUBLISHED', 'FULL') AND departure_at > now()));
END;
$function$;

-- 8. Jobs and grants -------------------------------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('ridemate-account-actions-every-15-minutes', '*/15 * * * *', 'SELECT private.end_ride_account_actions()');
    PERFORM cron.schedule('ridemate-policy-reminder-daily', '20 5 * * *', 'SELECT private.remind_ride_policies()');
  END IF;
END $do$;
REVOKE ALL ON FUNCTION
  private.ride_two_wheelers_open(),
  private.ride_compliance_missing(TEXT),
  private.guard_ride_region(),
  private.lock_ride_acceptance(),
  private.ride_declarations(TEXT),
  private.use_ride_acceptance(UUID, TEXT, UUID[], UUID),
  private.need_ride_acceptance(),
  private.remind_ride_policies(),
  private.ride_restricted(UUID, TEXT),
  private.guard_ride_use(),
  private.end_ride_suspension(UUID, TEXT),
  private.lift_ride_action(UUID, UUID, TEXT),
  private.end_ride_account_actions(),
  private.ride_report_serious(TEXT),
  private.check_ride_evidence(UUID, UUID),
  private.ride_insurance_status(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION
  public.get_ride_compliance(),
  public.set_ride_compliance_item(TEXT, BOOLEAN, TEXT, TEXT),
  public.accept_ride_policies(TEXT, TEXT, TEXT[], UUID),
  public.take_ride_account_action(UUID, TEXT, TEXT, TEXT, INTEGER, UUID, UUID),
  public.lift_ride_account_action(UUID, TEXT),
  public.get_my_ride_account_actions(),
  public.submit_ride_appeal(UUID, TEXT),
  public.decide_ride_appeal(UUID, BOOLEAN, TEXT),
  public.get_ride_account_actions(UUID, INTEGER),
  public.get_ride_policy_acceptances(UUID),
  public.check_ride_evidence(UUID),
  public.save_ride_evidence(UUID, UUID, TEXT, TEXT, INTEGER),
  public.open_ride_evidence(UUID),
  public.update_ride_report(UUID, TEXT, TEXT, TEXT),
  public.confirm_ride_insurance(UUID, BOOLEAN, BOOLEAN, TEXT),
  public.get_ride_admin_insurance(UUID),
  public.submit_ride_fraud_claim(UUID, INTEGER, TEXT, TEXT),
  public.decide_ride_fraud_claim(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, TEXT, TEXT),
  public.mark_ride_fraud_claim_paid(UUID, TEXT),
  public.get_ride_fraud_claims(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.get_ride_compliance(),
  public.set_ride_compliance_item(TEXT, BOOLEAN, TEXT, TEXT),
  public.accept_ride_policies(TEXT, TEXT, TEXT[], UUID),
  public.take_ride_account_action(UUID, TEXT, TEXT, TEXT, INTEGER, UUID, UUID),
  public.lift_ride_account_action(UUID, TEXT),
  public.get_my_ride_account_actions(),
  public.submit_ride_appeal(UUID, TEXT),
  public.decide_ride_appeal(UUID, BOOLEAN, TEXT),
  public.get_ride_account_actions(UUID, INTEGER),
  public.get_ride_policy_acceptances(UUID),
  public.check_ride_evidence(UUID),
  public.open_ride_evidence(UUID),
  public.update_ride_report(UUID, TEXT, TEXT, TEXT),
  public.confirm_ride_insurance(UUID, BOOLEAN, BOOLEAN, TEXT),
  public.get_ride_admin_insurance(UUID),
  public.submit_ride_fraud_claim(UUID, INTEGER, TEXT, TEXT),
  public.decide_ride_fraud_claim(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, TEXT, TEXT),
  public.mark_ride_fraud_claim_paid(UUID, TEXT),
  public.get_ride_fraud_claims(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_ride_evidence(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;
