-- 20261230164345_ridemate_foundation.sql
-- Phase 12B.1: YatraSetu RideMate Backend Foundation (Disabled by default)

-- 1. Feature Flags (backend-enforced, disabled by default)
CREATE TABLE public.ride_feature_flags (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  membership_enabled BOOLEAN NOT NULL DEFAULT false,
  vehicle_registration_enabled BOOLEAN NOT NULL DEFAULT false,
  public_rides_enabled BOOLEAN NOT NULL DEFAULT false,
  college_rides_enabled BOOLEAN NOT NULL DEFAULT false,
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID NULL REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.ride_feature_flags (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ride_feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_feature_flags TO authenticated;
CREATE POLICY ride_feature_flags_read ON public.ride_feature_flags FOR SELECT TO authenticated USING (true);

-- 2. Colleges (multi-institution, optional for public rides)
CREATE TABLE public.ride_colleges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  approved_email_domains TEXT[] NOT NULL DEFAULT '{}'::text[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_colleges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_colleges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_colleges TO authenticated;
CREATE POLICY ride_colleges_read ON public.ride_colleges FOR SELECT TO authenticated USING (is_active = true OR private.is_admin());

-- 3. RideMate Members
CREATE TABLE public.ride_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  profile_photo_path TEXT NULL,
  membership_status TEXT NOT NULL DEFAULT 'pending' CHECK (membership_status IN ('pending', 'active', 'rejected', 'suspended', 'deactivated')),
  identity_verification_status TEXT NOT NULL DEFAULT 'unsubmitted' CHECK (identity_verification_status IN ('unsubmitted', 'pending', 'approved', 'rejected')),
  adult_verified_at TIMESTAMPTZ NULL,
  phone_verified_at TIMESTAMPTZ NULL,
  terms_accepted_at TIMESTAMPTZ NOT NULL,
  terms_version TEXT NOT NULL,
  privacy_consent_at TIMESTAMPTZ NOT NULL,
  suspended_at TIMESTAMPTZ NULL,
  suspension_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_members TO authenticated;
CREATE POLICY ride_members_select ON public.ride_members FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_admin());

-- 4. Optional College Verifications
CREATE TABLE public.ride_college_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id UUID NOT NULL REFERENCES public.ride_colleges(id),
  student_id_number TEXT NULL,
  college_email TEXT NULL,
  doc_path TEXT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  reviewed_by UUID NULL REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ NULL,
  rejection_reason TEXT NULL,
  expires_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_college_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_college_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_college_verifications TO authenticated;
CREATE POLICY ride_college_verif_select ON public.ride_college_verifications FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_admin());

-- 5. Registered Vehicles (2-wheelers & 4-wheelers)
CREATE TABLE public.ride_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN (
    'motorcycle', 'scooter', 'electric_motorcycle', 'electric_scooter',
    'hatchback', 'sedan', 'suv', 'muv', 'electric_car', 'other_passenger_car'
  )),
  manufacturer TEXT NOT NULL,
  model TEXT NOT NULL,
  registration_number TEXT NOT NULL UNIQUE,
  vehicle_colour TEXT NOT NULL,
  fuel_type TEXT NOT NULL,
  registered_seating_capacity INTEGER NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'approved', 'rejected')),
  verified_by UUID NULL REFERENCES auth.users(id),
  verified_at TIMESTAMPTZ NULL,
  rejection_reason TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ride_vehicles_capacity_check CHECK (
    (vehicle_type IN ('motorcycle', 'scooter', 'electric_motorcycle', 'electric_scooter') AND registered_seating_capacity BETWEEN 1 AND 2)
    OR (vehicle_type IN ('hatchback', 'sedan', 'suv', 'muv', 'electric_car', 'other_passenger_car') AND registered_seating_capacity BETWEEN 2 AND 9)
  )
);

ALTER TABLE public.ride_vehicles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_vehicles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_vehicles TO authenticated;
CREATE POLICY ride_vehicles_select ON public.ride_vehicles FOR SELECT TO authenticated USING (owner_id = auth.uid() OR private.is_admin());

-- 6. Normalized RideMate Documents
CREATE TABLE public.ride_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vehicle_id UUID NULL REFERENCES public.ride_vehicles(id) ON DELETE CASCADE,
  doc_category TEXT NOT NULL CHECK (doc_category IN (
    'identity_age', 'college_id', 'driving_licence', 'rc', 'insurance', 'pollution', 'vehicle_photo'
  )),
  file_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'replaced')),
  expires_at DATE NULL,
  reviewed_by UUID NULL REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ NULL,
  rejection_reason TEXT NULL,
  replaced_by_id UUID NULL REFERENCES public.ride_documents(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_documents TO authenticated;
CREATE POLICY ride_documents_select ON public.ride_documents FOR SELECT TO authenticated USING (owner_id = auth.uid() OR private.is_admin());

-- 7. RideMate Notifications & Verification Audit
CREATE TABLE public.ride_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.ride_notifications TO authenticated;
CREATE POLICY ride_notifications_select ON public.ride_notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY ride_notifications_update ON public.ride_notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.ride_verification_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES auth.users(id),
  target_user_id UUID NOT NULL REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ride_verification_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_verification_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_verification_audit TO authenticated;
CREATE POLICY ride_audit_admin_select ON public.ride_verification_audit FOR SELECT TO authenticated USING (private.is_admin());

-- 8. Private Storage Bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ridemate-docs',
  'ridemate-docs',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- 9. Private Helper: Feature Flag Guard
CREATE OR REPLACE FUNCTION private.require_ridemate_enabled(p_scope TEXT DEFAULT 'membership')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_f public.ride_feature_flags%ROWTYPE;
BEGIN
  SELECT * INTO v_f FROM public.ride_feature_flags WHERE id = 1;
  IF NOT FOUND OR v_f.maintenance_mode THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: RideMate is currently in maintenance mode' USING ERRCODE = 'P0001';
  END IF;
  IF p_scope = 'membership' AND NOT v_f.membership_enabled THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: RideMate membership is currently disabled' USING ERRCODE = 'P0001';
  END IF;
  IF p_scope = 'public' AND NOT v_f.public_rides_enabled THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: Public rides are disabled';
  END IF;
  IF p_scope = 'vehicle' AND NOT v_f.vehicle_registration_enabled THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: RideMate vehicle registration is currently disabled' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.require_ridemate_enabled(TEXT) FROM PUBLIC, anon, authenticated;

-- 10. Public RPCs
CREATE OR REPLACE FUNCTION public.register_ride_member(
  p_display_name TEXT,
  p_terms_version TEXT,
  p_accept_terms BOOLEAN,
  p_accept_privacy BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email_confirmed TIMESTAMPTZ;
  v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('membership');
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required' USING ERRCODE = 'P0001';
  END IF;
  SELECT email_confirmed_at INTO v_email_confirmed FROM auth.users WHERE id = v_uid;
  IF v_email_confirmed IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN_UNVERIFIED_EMAIL: Verified email required' USING ERRCODE = 'P0001';
  END IF;
  IF p_accept_terms IS DISTINCT FROM true OR p_accept_privacy IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Terms and privacy consent required' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(COALESCE(p_display_name, ''))) < 2 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Valid display name required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_members (user_id, display_name, terms_accepted_at, terms_version, privacy_consent_at)
  VALUES (v_uid, trim(p_display_name), now(), trim(p_terms_version), now())
  RETURNING id INTO v_id;

  INSERT INTO public.ride_notifications (user_id, event_type, title, body)
  VALUES (v_uid, 'MEMBERSHIP_SUBMITTED', 'RideMate Registration Received', 'Your RideMate membership is pending verification.');

  RETURN jsonb_build_object('member_id', v_id, 'membership_status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.register_ride_vehicle(
  p_vehicle_type TEXT,
  p_manufacturer TEXT,
  p_model TEXT,
  p_registration_number TEXT,
  p_vehicle_colour TEXT,
  p_fuel_type TEXT,
  p_registered_seating_capacity INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_norm_reg TEXT := upper(regexp_replace(trim(COALESCE(p_registration_number, '')), '[^A-Za-z0-9]', '', 'g'));
  v_id UUID;
BEGIN
  PERFORM private.require_ridemate_enabled('vehicle');
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = v_uid AND membership_status IN ('pending', 'active')) THEN
    RAISE EXCEPTION 'FORBIDDEN: Active or pending RideMate membership required' USING ERRCODE = 'P0001';
  END IF;
  IF length(v_norm_reg) < 6 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Valid registration number required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_vehicles (
    owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity
  )
  VALUES (
    v_uid, p_vehicle_type, trim(p_manufacturer), trim(p_model), v_norm_reg, trim(p_vehicle_colour), trim(p_fuel_type), p_registered_seating_capacity
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('vehicle_id', v_id, 'registration_number', v_norm_reg, 'verification_status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.review_ride_document(
  p_document_id UUID,
  p_decision TEXT,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin UUID := auth.uid();
  v_doc public.ride_documents%ROWTYPE;
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Decision must be approved or rejected' USING ERRCODE = 'P0001';
  END IF;
  IF p_decision = 'rejected' AND length(trim(COALESCE(p_rejection_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Rejection reason required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_doc FROM public.ride_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Document not found' USING ERRCODE = 'P0001';
  END IF;
  IF v_doc.owner_id = v_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION: Cannot review own document' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ride_documents
  SET status = p_decision, reviewed_by = v_admin, reviewed_at = now(), rejection_reason = p_rejection_reason
  WHERE id = p_document_id;

  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason)
  VALUES (v_admin, v_doc.owner_id, 'REVIEW_DOCUMENT_' || upper(p_decision), 'ride_documents', p_document_id, p_rejection_reason);

  RETURN jsonb_build_object('document_id', p_document_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.suspend_ride_member(p_user_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Suspension reason required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ride_members
  SET membership_status = 'suspended', suspended_at = now(), suspension_reason = trim(p_reason), updated_at = now()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Member not found' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason)
  VALUES (v_admin, p_user_id, 'SUSPEND_MEMBER', 'ride_members', p_user_id, trim(p_reason));

  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', 'suspended');
END;
$$;

CREATE OR REPLACE FUNCTION public.reinstate_ride_member(p_user_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ride_members
  SET membership_status = 'active', suspended_at = NULL, suspension_reason = NULL, updated_at = now()
  WHERE user_id = p_user_id AND membership_status = 'suspended';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Suspended member not found' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason)
  VALUES (v_admin, p_user_id, 'REINSTATE_MEMBER', 'ride_members', p_user_id, trim(COALESCE(p_reason, 'Reinstated')));

  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', 'active');
END;
$$;

REVOKE ALL ON FUNCTION public.register_ride_member(TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_ride_member(TEXT, TEXT, BOOLEAN, BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.register_ride_vehicle(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_ride_vehicle(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.review_ride_document(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_ride_document(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.suspend_ride_member(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suspend_ride_member(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.reinstate_ride_member(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reinstate_ride_member(UUID, TEXT) TO authenticated;


-- 11. Designated RideMate Reviewers (ordinary admins do NOT automatically get document access)
CREATE TABLE public.ride_reviewers (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  granted_by UUID NULL REFERENCES auth.users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ NULL
);

ALTER TABLE public.ride_reviewers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ride_reviewers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ride_reviewers TO authenticated;
CREATE POLICY ride_reviewers_select ON public.ride_reviewers FOR SELECT TO authenticated USING (user_id = auth.uid() OR private.is_admin());

CREATE OR REPLACE FUNCTION private.is_ride_reviewer()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_admin()
    AND EXISTS (
      SELECT 1 FROM public.ride_reviewers rr
      WHERE rr.user_id = auth.uid() AND rr.is_active = true AND rr.revoked_at IS NULL
    );
$$;

REVOKE ALL ON FUNCTION private.is_ride_reviewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_ride_reviewer() TO authenticated;

-- Restrict sensitive document SELECT to owner or designated reviewer
DROP POLICY IF EXISTS ride_documents_select ON public.ride_documents;
CREATE POLICY ride_documents_select ON public.ride_documents FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR private.is_ride_reviewer());

-- 12. Missing Membership, College, Vehicle, Document, Eligibility & Admin RPCs
CREATE OR REPLACE FUNCTION public.get_my_ride_profile()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT to_jsonb(rm.*) FROM public.ride_members rm WHERE rm.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.update_ride_profile(p_display_name TEXT, p_profile_photo_path TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET display_name = trim(p_display_name), profile_photo_path = COALESCE(p_profile_photo_path, profile_photo_path), updated_at = now() WHERE user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('updated', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.deactivate_ride_membership()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET membership_status = 'deactivated', updated_at = now() WHERE user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('membership_status', 'deactivated');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_ride_eligibility()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_m public.ride_members%ROWTYPE;
  v_email_ok BOOLEAN := false;
  v_passenger_ok BOOLEAN := false;
  v_college_ok BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  SELECT email_confirmed_at IS NOT NULL INTO v_email_ok FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_m FROM public.ride_members WHERE user_id = v_uid;
  v_passenger_ok := v_email_ok AND v_m.id IS NOT NULL AND v_m.membership_status = 'active'
    AND v_m.identity_verification_status = 'approved' AND v_m.adult_verified_at IS NOT NULL AND v_m.phone_verified_at IS NOT NULL;
  SELECT EXISTS (SELECT 1 FROM public.ride_college_verifications WHERE user_id = v_uid AND status = 'approved' AND (expires_at IS NULL OR expires_at > now())) INTO v_college_ok;
  RETURN jsonb_build_object('passenger_eligible', v_passenger_ok, 'college_verified', v_college_ok, 'membership_status', v_m.membership_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_ride_membership(p_user_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001'; END IF;
  IF p_user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  IF p_decision NOT IN ('active', 'rejected') THEN RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_members SET membership_status = p_decision, identity_verification_status = CASE WHEN p_decision = 'active' THEN 'approved' ELSE 'rejected' END, adult_verified_at = CASE WHEN p_decision = 'active' THEN COALESCE(adult_verified_at, now()) ELSE adult_verified_at END, updated_at = now() WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, p_user_id, 'REVIEW_MEMBERSHIP_' || upper(p_decision), 'ride_members', p_user_id, p_reason);
  RETURN jsonb_build_object('user_id', p_user_id, 'membership_status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_available_ride_colleges()
RETURNS SETOF public.ride_colleges LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_colleges WHERE is_active = true ORDER BY name;
$$;

CREATE OR REPLACE FUNCTION public.submit_college_verification(p_college_id UUID, p_student_id TEXT, p_college_email TEXT DEFAULT NULL, p_doc_path TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid(); v_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_college_verifications (user_id, college_id, student_id_number, college_email, doc_path) VALUES (v_uid, p_college_id, trim(p_student_id), p_college_email, p_doc_path) RETURNING id INTO v_id;
  RETURN jsonb_build_object('verification_id', v_id, 'status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.review_college_verification(p_verification_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid(); v_v public.ride_college_verifications%ROWTYPE;
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_v FROM public.ride_college_verifications WHERE id = p_verification_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.user_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_college_verifications SET status = p_decision, reviewed_by = v_admin, reviewed_at = now(), rejection_reason = p_reason WHERE id = p_verification_id;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, v_v.user_id, 'REVIEW_COLLEGE_' || upper(p_decision), 'ride_college_verifications', p_verification_id, p_reason);
  RETURN jsonb_build_object('verification_id', p_verification_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_college_verification(p_verification_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_college_verifications SET status = 'revoked', rejection_reason = p_reason WHERE id = p_verification_id;
  RETURN jsonb_build_object('verification_id', p_verification_id, 'status', 'revoked');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_vehicles()
RETURNS SETOF public.ride_vehicles LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_vehicles WHERE owner_id = auth.uid() ORDER BY created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.update_ride_vehicle(p_vehicle_id UUID, p_vehicle_colour TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_vehicles SET vehicle_colour = trim(p_vehicle_colour), updated_at = now() WHERE id = p_vehicle_id AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('updated', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.deactivate_ride_vehicle(p_vehicle_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_vehicles SET is_active = false, updated_at = now() WHERE id = p_vehicle_id AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object('is_active', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_ride_vehicle(p_vehicle_id UUID, p_decision TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid(); v_v public.ride_vehicles%ROWTYPE;
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Designated reviewer required' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_v FROM public.ride_vehicles WHERE id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF v_v.owner_id = v_admin THEN RAISE EXCEPTION 'FORBIDDEN_SELF_VERIFICATION' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_vehicles SET verification_status = p_decision, verified_by = v_admin, verified_at = now(), rejection_reason = p_reason, updated_at = now() WHERE id = p_vehicle_id;
  INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id, reason) VALUES (v_admin, v_v.owner_id, 'REVIEW_VEHICLE_' || upper(p_decision), 'ride_vehicles', p_vehicle_id, p_reason);
  RETURN jsonb_build_object('vehicle_id', p_vehicle_id, 'verification_status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_ride_documents()
RETURNS SETOF public.ride_documents LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_documents WHERE owner_id = auth.uid() ORDER BY created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.revoke_ride_document(p_document_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := auth.uid();
BEGIN
  IF v_admin IS NULL OR NOT private.is_ride_reviewer() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.ride_documents SET status = 'rejected', rejection_reason = p_reason WHERE id = p_document_id;
  RETURN jsonb_build_object('document_id', p_document_id, 'status', 'rejected');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_ride_verifications()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'members', (SELECT COALESCE(jsonb_agg(rm.*), '[]'::jsonb) FROM public.ride_members rm WHERE rm.membership_status = 'pending'),
    'vehicles', (SELECT COALESCE(jsonb_agg(rv.*), '[]'::jsonb) FROM public.ride_vehicles rv WHERE rv.verification_status = 'pending'),
    'documents', (SELECT COALESCE(jsonb_agg(rd.*), '[]'::jsonb) FROM public.ride_documents rd WHERE rd.status = 'pending')
  ) WHERE private.is_ride_reviewer();
$$;

CREATE OR REPLACE FUNCTION public.get_ride_verification_history(p_user_id UUID)
RETURNS SETOF public.ride_verification_audit LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM public.ride_verification_audit WHERE private.is_ride_reviewer() AND target_user_id = p_user_id ORDER BY created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_ride_profile() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_my_ride_profile() TO authenticated;
REVOKE ALL ON FUNCTION public.update_ride_profile(TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.update_ride_profile(TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.deactivate_ride_membership() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.deactivate_ride_membership() TO authenticated;
REVOKE ALL ON FUNCTION public.get_ride_eligibility() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_ride_eligibility() TO authenticated;
REVOKE ALL ON FUNCTION public.review_ride_membership(UUID, TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.review_ride_membership(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_available_ride_colleges() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_available_ride_colleges() TO authenticated;
REVOKE ALL ON FUNCTION public.submit_college_verification(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.submit_college_verification(UUID, TEXT, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.review_college_verification(UUID, TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.review_college_verification(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.revoke_college_verification(UUID, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.revoke_college_verification(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_ride_vehicles() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_my_ride_vehicles() TO authenticated;
REVOKE ALL ON FUNCTION public.update_ride_vehicle(UUID, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.update_ride_vehicle(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.deactivate_ride_vehicle(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.deactivate_ride_vehicle(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.review_ride_vehicle(UUID, TEXT, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.review_ride_vehicle(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_ride_documents() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_my_ride_documents() TO authenticated;
REVOKE ALL ON FUNCTION public.revoke_ride_document(UUID, TEXT) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.revoke_ride_document(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_pending_ride_verifications() FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_pending_ride_verifications() TO authenticated;
REVOKE ALL ON FUNCTION public.get_ride_verification_history(UUID) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.get_ride_verification_history(UUID) TO authenticated;


-- 13. Hybrid Verification: Automatic 18+ DOB check + Document Expiry Management
ALTER TABLE public.ride_members
  ADD COLUMN IF NOT EXISTS date_of_birth DATE NULL,
  ADD CONSTRAINT ride_members_adult_dob_check CHECK (
    date_of_birth IS NULL OR date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')::date
  );

CREATE OR REPLACE FUNCTION public.check_ride_document_expiries()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_expired_count INTEGER := 0;
  v_reminded_count INTEGER := 0;
  v_doc RECORD;
  v_days INTEGER;
  v_ev TEXT;
BEGIN
  UPDATE public.ride_documents
  SET status = 'expired'
  WHERE status = 'approved' AND expires_at IS NOT NULL AND expires_at < CURRENT_DATE;
  GET DIAGNOSTICS v_expired_count = ROW_COUNT;

  FOR v_doc IN
    SELECT id, owner_id, doc_category, expires_at
    FROM public.ride_documents
    WHERE status = 'approved' AND expires_at IS NOT NULL
      AND expires_at BETWEEN CURRENT_DATE AND (CURRENT_DATE + 30)
  LOOP
    v_days := (v_doc.expires_at - CURRENT_DATE);
    v_ev := CASE
      WHEN v_days <= 1 THEN 'DOC_EXPIRY_1D_' || v_doc.id::text
      WHEN v_days <= 7 THEN 'DOC_EXPIRY_7D_' || v_doc.id::text
      ELSE 'DOC_EXPIRY_30D_' || v_doc.id::text
    END;
    IF NOT EXISTS (SELECT 1 FROM public.ride_notifications WHERE user_id = v_doc.owner_id AND event_type = v_ev) THEN
      INSERT INTO public.ride_notifications (user_id, event_type, title, body)
      VALUES (v_doc.owner_id, v_ev, 'Document Expiring Soon', 'Your ' || v_doc.doc_category || ' expires on ' || v_doc.expires_at::text || '.');
      v_reminded_count := v_reminded_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('expired', v_expired_count, 'reminded', v_reminded_count);
END;
$$;

REVOKE ALL ON FUNCTION public.check_ride_document_expiries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_ride_document_expiries() TO service_role;
