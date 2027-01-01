-- Admin > Settings > Policy Management could never publish: nobody may write to agency_settings directly.
-- Administrators publish through this function, for the three website policies only, and it is in the audit log.
-- An empty text takes a policy back, and the website then shows the draft again.
CREATE FUNCTION public.publish_agency_policy(p_policy TEXT, p_text TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID; v_text TEXT := nullif(trim(p_text), '');
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(p_policy, '') NOT IN ('terms', 'privacy', 'refund') OR length(v_text) > 100000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Choose a policy and use at most 100,000 letters' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.agency_settings SET
    terms_and_conditions = CASE WHEN p_policy = 'terms' THEN v_text ELSE terms_and_conditions END,
    privacy_policy = CASE WHEN p_policy = 'privacy' THEN v_text ELSE privacy_policy END,
    refund_policy = CASE WHEN p_policy = 'refund' THEN v_text ELSE refund_policy END,
    updated_by = auth.uid()
  WHERE id = (SELECT id FROM public.agency_settings LIMIT 1) RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND: Save the agency settings first' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.log_audit(auth.uid(), 'PUBLISH_POLICY', 'agency_settings', v_id, jsonb_build_object('policy', p_policy, 'letters', coalesce(length(v_text), 0)));
  RETURN jsonb_build_object('policy', p_policy, 'published', v_text IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.publish_agency_policy(TEXT, TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publish_agency_policy(TEXT, TEXT) TO authenticated;
