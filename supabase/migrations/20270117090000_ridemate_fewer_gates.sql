-- Fewer internal gates for the Super Admin.
--   Removed: the separate lock on seat bookings. Bookings now follow the main ride switch, which carries the same requirement,
--   the compulsory approval text for every setting and every State, and the long text for a document.
--   Kept: who changed what, when, and the old and new value go to the audit log. A reason is optional.
--   Kept: the State licence or legal opinion for opening rides and for live payments, and Razorpay's approval for live payments.
-- Switches nothing on or off, records no approval and deletes nothing.

UPDATE public.ride_compliance_items SET needed_for = array_remove(needed_for, 'bookings_enabled') WHERE 'bookings_enabled' = ANY (needed_for);

ALTER TABLE public.ride_compliance_items DROP CONSTRAINT ride_compliance_items_check;
ALTER TABLE public.ride_compliance_items ADD CONSTRAINT ride_compliance_items_check CHECK (status = 'open' OR length(reference) >= 5);

-- No seat is booked while the main ride switch is off, whatever the booking switch says.
CREATE OR REPLACE FUNCTION private.require_ride_flag(p_flag text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_f JSONB;
BEGIN
  SELECT to_jsonb(f) INTO v_f FROM public.ride_feature_flags f WHERE f.id = 1;
  IF v_f IS NULL OR (v_f->>'maintenance_mode')::boolean OR NOT coalesce((v_f->>p_flag)::boolean, false)
    OR (p_flag = 'bookings_enabled' AND NOT (v_f->>'public_rides_enabled')::boolean) THEN
    RAISE EXCEPTION 'FEATURE_DISABLED: This RideMate feature is not available yet' USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

CREATE FUNCTION private.ride_note(p_note TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(nullif(left(trim(p_note), 1000), ''), 'No reason given');
$$;
REVOKE ALL ON FUNCTION private.ride_note(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag text, p_enabled boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_missing TEXT[]; v_old BOOLEAN;
BEGIN
  IF p_enabled IS NULL OR p_flag IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'college_rides_enabled', 'cleanup_enabled', 'maintenance_mode', 'fraud_assistance_enabled',
    'car_pooling_enabled', 'bike_pooling_enabled', 'scooty_pooling_enabled', 'ride_publishing_enabled', 'passenger_requests_enabled') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Unknown setting' USING ERRCODE = 'P0001';
  END IF;
  IF p_enabled AND NOT (p_flag = 'payments_enabled' AND (SELECT payment_mode = 'test' FROM public.ride_feature_flags WHERE id = 1)) THEN
    v_missing := private.ride_compliance_missing(p_flag);
    IF v_missing <> '{}' THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: First record this under Legal requirements: %', array_to_string(v_missing, ', ') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  SELECT (to_jsonb(f)->>p_flag)::boolean INTO v_old FROM public.ride_feature_flags f WHERE f.id = 1 FOR UPDATE;
  EXECUTE format('UPDATE public.ride_feature_flags SET %I = $1, updated_by = $2, updated_at = now() WHERE id = 1', p_flag) USING p_enabled, v_admin;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FLAG', p_flag, jsonb_build_object('from', v_old, 'enabled', p_enabled, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('flag', p_flag, 'enabled', p_enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_payment_mode(p_mode text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old TEXT; v_missing TEXT[];
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('test', 'live') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose Sandbox or Live' USING ERRCODE = 'P0001'; END IF;
  SELECT payment_mode INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  IF p_mode = 'live' THEN
    v_missing := private.ride_compliance_missing('payments_enabled');
    IF v_missing <> '{}' THEN
      RAISE EXCEPTION 'COMPLIANCE_REQUIRED: Live payments need this on record first: %', array_to_string(v_missing, ', ') USING ERRCODE = 'P0001';
    END IF;
  END IF;
  UPDATE public.ride_feature_flags SET payment_mode = p_mode, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_PAYMENT_MODE', 'payment_mode', jsonb_build_object('from', v_old, 'to', p_mode, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('payment_mode', p_mode);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_payment_timing(p_timing text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old TEXT;
BEGIN
  IF p_timing IS NULL OR p_timing NOT IN ('before', 'after') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Choose before or after the ride' USING ERRCODE = 'P0001'; END IF;
  SELECT payment_timing INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET payment_timing = p_timing, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_PAYMENT_TIMING', 'payment_timing', jsonb_build_object('from', v_old, 'to', p_timing, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('payment_timing', p_timing);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_platform_fee(p_car numeric, p_two_wheeler numeric, p_transaction_paise integer, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_transaction_paise IS NULL
    OR p_car NOT BETWEEN 0 AND 100 OR p_two_wheeler NOT BETWEEN 0 AND 100 OR p_transaction_paise NOT BETWEEN 0 AND 10000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 100 percent, and a transaction fee of ₹0 to ₹100' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_feature_flags SET car_fee_percent = p_car, two_wheeler_fee_percent = p_two_wheeler, transaction_fee_paise = p_transaction_paise,
    updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FEE', 'platform_fee', jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'transaction_paise', p_transaction_paise, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'transaction_paise', p_transaction_paise);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_contribution_rates(p_car integer, p_two_wheeler integer, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin();
BEGIN
  IF p_car IS NULL OR p_two_wheeler IS NULL OR p_car NOT BETWEEN 100 AND 3000 OR p_two_wheeler NOT BETWEEN 50 AND 1000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use ₹1 to ₹30 per km for cars and ₹0.50 to ₹10 for two-wheelers' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_feature_flags SET car_paise_per_km = p_car, two_wheeler_paise_per_km = p_two_wheeler, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_RATES', 'contribution', jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('car', p_car, 'two_wheeler', p_two_wheeler);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_fraud_maximum(p_paise integer, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old INTEGER;
BEGIN
  IF p_paise IS NULL OR p_paise NOT BETWEEN 100 AND 100000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Use ₹1 to ₹1,000. The published Fraud Assistance Policy allows no more' USING ERRCODE = 'P0001';
  END IF;
  SELECT fraud_assistance_max_paise INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET fraud_assistance_max_paise = p_paise, updated_by = v_admin, updated_at = now() WHERE id = 1;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_FRAUD_MAXIMUM', 'fraud_assistance_max_paise', jsonb_build_object('from_paise', v_old, 'to_paise', p_paise, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('fraud_assistance_max_paise', p_paise);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_region(p_state text, p_enabled boolean, p_motorcycle boolean, p_scooter boolean, p_car boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_state TEXT := lower(trim(p_state));
BEGIN
  INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by)
  VALUES (v_state, p_enabled, p_motorcycle, p_scooter, p_car, private.ride_note(p_note), v_admin)
  ON CONFLICT (state) DO UPDATE SET is_enabled = EXCLUDED.is_enabled, motorcycle_enabled = EXCLUDED.motorcycle_enabled,
    scooter_enabled = EXCLUDED.scooter_enabled, car_enabled = EXCLUDED.car_enabled, compliance_note = EXCLUDED.compliance_note,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_REGION', v_state,
    jsonb_build_object('enabled', p_enabled, 'motorcycle', p_motorcycle, 'scooter', p_scooter, 'car', p_car, 'note', private.ride_note(p_note)));
  RETURN jsonb_build_object('state', v_state, 'enabled', p_enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_ride_compliance_item(p_key text, p_documented boolean, p_reference text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_flag TEXT; v_on BOOLEAN; v_off TEXT[] := '{}';
BEGIN
  IF p_documented IS NULL OR (p_documented AND length(trim(coalesce(p_reference, ''))) < 5) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Write the number of the document, or its date and sender' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ride_compliance_items SET status = CASE WHEN p_documented THEN 'documented' ELSE 'open' END, reference = nullif(trim(p_reference), ''),
    note = private.ride_note(p_note), updated_by = v_admin, updated_at = now() WHERE key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details)
  VALUES (v_admin, 'SET_COMPLIANCE', p_key, jsonb_build_object('documented', p_documented, 'reference', trim(p_reference), 'note', private.ride_note(p_note)));
  IF NOT p_documented THEN
    FOREACH v_flag IN ARRAY ARRAY['public_rides_enabled', 'bookings_enabled', 'payments_enabled', 'fraud_assistance_enabled'] LOOP
      SELECT (to_jsonb(f)->>v_flag)::boolean INTO v_on FROM public.ride_feature_flags f WHERE f.id = 1;
      IF v_flag = 'payments_enabled' AND (SELECT payment_mode = 'test' FROM public.ride_feature_flags WHERE id = 1) THEN CONTINUE; END IF;
      IF v_on AND private.ride_compliance_missing(v_flag) <> '{}' THEN
        PERFORM public.set_ride_feature_flag(v_flag, false, 'Switched off: ' || p_key || ' is no longer documented');
        v_off := v_off || v_flag;
      END IF;
    END LOOP;
    IF private.ride_compliance_missing('payments_enabled') <> '{}' AND (SELECT payment_mode = 'live' FROM public.ride_feature_flags WHERE id = 1) THEN
      PERFORM public.set_ride_payment_mode('test', 'Back to Sandbox: ' || p_key || ' is no longer documented');
    END IF;
  END IF;
  RETURN jsonb_build_object('key', p_key, 'documented', p_documented, 'switched_off', to_jsonb(v_off));
END;
$function$;
