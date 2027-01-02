-- Phase 8, part 2. Nothing is deleted.
-- 1. Second step of signing in (authenticator app) for staff. An account without an app keeps working as before, so nobody is locked out:
--    the database asks for the second step only once an app is set up, or when a Super Admin has made it a rule for everybody.
-- 2. Sensitive actions ask again who is there, if the last sign-in is older than some minutes.
-- 3. UPI IDs of drivers and licence numbers are stored sealed (AES-256-GCM, made and opened only in Edge Functions).
-- 4. Limits against floods, in one table.

------------------------------------------------------------------ 1. second step
CREATE TABLE public.staff_security (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  second_step_required BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.staff_security DEFAULT VALUES;
CREATE TABLE public.staff_recovery_codes (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL, -- SHA-256 of a random 80-bit code. The code itself is shown once and never stored.
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, code_hash)
);
CREATE TABLE public.staff_recovery_attempts (user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX staff_recovery_attempts_user ON public.staff_recovery_attempts (user_id, at);
ALTER TABLE public.staff_security ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_recovery_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_security, public.staff_recovery_codes, public.staff_recovery_attempts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.has_second_step(p_user UUID) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = p_user AND f.status::text = 'verified');
END $$;

-- ok | second_step (an app is set up, the code is missing) | enroll (a rule asks for an app, none is set up) | not_staff
CREATE FUNCTION private.staff_state() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT coalesce(private.is_authenticated_verified(), false) OR NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role = 'admin') THEN RETURN 'not_staff'; END IF;
  IF private.has_second_step(auth.uid()) THEN RETURN CASE WHEN auth.jwt()->>'aal' = 'aal2' THEN 'ok' ELSE 'second_step' END; END IF;
  RETURN CASE WHEN EXISTS (SELECT 1 FROM public.staff_security WHERE second_step_required) THEN 'enroll' ELSE 'ok' END;
END $$;

-- Every rule and function for administrators goes through this one.
CREATE OR REPLACE FUNCTION private.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT private.staff_state() = 'ok'; $$;
CREATE OR REPLACE FUNCTION public.my_staff_session() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT private.staff_state(); $$;

------------------------------------------------------------------ 2. who is there?
-- The time of the last proof is part of the session that Supabase signs. With an app only its code counts.
CREATE FUNCTION private.identity_confirmed(p_minutes INTEGER) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_last BIGINT;
BEGIN
  SELECT max((a->>'timestamp')::bigint) INTO v_last FROM jsonb_array_elements(CASE WHEN jsonb_typeof(auth.jwt()->'amr') = 'array' THEN auth.jwt()->'amr' ELSE '[]'::jsonb END) a
    WHERE NOT private.has_second_step(auth.uid()) OR a->>'method' LIKE '%totp%';
  RETURN coalesce(to_timestamp(v_last) > now() - make_interval(mins => p_minutes), false);
END $$;
CREATE FUNCTION private.need_identity(p_minutes INTEGER DEFAULT 15) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF; -- our own server jobs; people always have an id
  IF NOT private.identity_confirmed(p_minutes) THEN RAISE EXCEPTION 'CONFIRM_IDENTITY: Please confirm that it is you' USING ERRCODE = 'P0001'; END IF;
END $$;
CREATE FUNCTION public.confirm_my_identity() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$ SELECT auth.uid() IS NOT NULL AND private.identity_confirmed(15); $$;

CREATE FUNCTION public.get_staff_security() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_state TEXT := private.staff_state(); v_me UUID := auth.uid(); v_super BOOLEAN := coalesce(private.is_ride_super_admin(), false);
BEGIN
  IF v_state = 'not_staff' THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Administrators only' USING ERRCODE = 'P0001'; END IF;
  IF v_state <> 'ok' THEN RETURN jsonb_build_object('state', v_state); END IF;
  RETURN jsonb_build_object('state', v_state, 'required', (SELECT second_step_required FROM public.staff_security), 'super_admin', v_super,
    'recovery_left', (SELECT count(*) FROM public.staff_recovery_codes WHERE user_id = v_me AND used_at IS NULL),
    'sessions', (SELECT coalesce(jsonb_agg(jsonb_build_object('since', s.created_at, 'last_used', coalesce(s.refreshed_at AT TIME ZONE 'UTC', s.updated_at, s.created_at), 'device', left(s.user_agent, 200), 'this', s.id::text = auth.jwt()->>'session_id') ORDER BY s.created_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM auth.sessions WHERE user_id = v_me ORDER BY created_at DESC LIMIT 20) s),
    'staff', CASE WHEN v_super THEN (SELECT jsonb_agg(jsonb_build_object('name', p.full_name, 'second_step', private.has_second_step(r.user_id)) ORDER BY p.full_name) FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id WHERE r.role = 'admin') END);
END $$;

-- Ten codes, shown once. New ones replace the old ones.
CREATE FUNCTION public.create_staff_recovery_codes() RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_codes TEXT[]; v_me UUID := auth.uid();
BEGIN
  IF NOT private.is_admin() OR NOT private.has_second_step(v_me) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Set up your authenticator app first' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.need_identity();
  SELECT array_agg(regexp_replace(left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 12) || right(replace(gen_random_uuid()::text, '-', ''), 8), '(.{5})(?=.)', '\1-', 'g')) INTO v_codes FROM generate_series(1, 10);
  DELETE FROM public.staff_recovery_codes WHERE user_id = v_me;
  INSERT INTO public.staff_recovery_codes (user_id, code_hash) SELECT v_me, encode(sha256(convert_to(replace(c, '-', ''), 'UTF8')), 'hex') FROM unnest(v_codes) c;
  PERFORM private.log_audit(v_me, 'STAFF_RECOVERY_CODES_MADE', 'staff_recovery_codes', v_me, '{}'::jsonb);
  RETURN v_codes;
END $$;

-- Lost phone: the password and one code remove the app, so that a new one can be set up. All other sign-ins of the account end.
CREATE FUNCTION public.use_staff_recovery_code(p_code TEXT) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_me UUID := auth.uid(); v_ok BOOLEAN;
BEGIN
  IF private.staff_state() <> 'second_step' THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Not needed' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recovery:' || v_me::text, 0));
  IF (SELECT count(*) FROM public.staff_recovery_attempts WHERE user_id = v_me AND at > now() - interval '1 hour') >= 5 THEN RAISE EXCEPTION 'RATE_LIMITED: Too many attempts. Try again in one hour' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.staff_recovery_attempts (user_id) VALUES (v_me);
  UPDATE public.staff_recovery_codes SET used_at = now() WHERE user_id = v_me AND used_at IS NULL
    AND code_hash = encode(sha256(convert_to(lower(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex') RETURNING true INTO v_ok;
  PERFORM private.log_audit(v_me, CASE WHEN v_ok THEN 'STAFF_RECOVERY_USED' ELSE 'STAFF_RECOVERY_REFUSED' END, 'staff_recovery_codes', v_me, '{}'::jsonb);
  IF v_ok IS NULL THEN RETURN false; END IF; -- no exception: the attempt must stay counted
  DELETE FROM auth.sessions WHERE user_id = v_me AND id::text IS DISTINCT FROM auth.jwt()->>'session_id';
  DELETE FROM auth.mfa_factors WHERE user_id = v_me;
  RETURN true;
END $$;

CREATE FUNCTION public.set_staff_second_step_rule(p_required BOOLEAN) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin();
BEGIN
  -- Only somebody who has it can ask it of others, and only with recovery codes in the drawer: so at least one Super Admin always gets in.
  IF NOT private.has_second_step(v_me) OR NOT EXISTS (SELECT 1 FROM public.staff_recovery_codes WHERE user_id = v_me AND used_at IS NULL) THEN
    RAISE EXCEPTION 'SECOND_STEP_MISSING: Set up your own authenticator app and recovery codes first' USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.need_identity();
  UPDATE public.staff_security SET second_step_required = p_required IS TRUE, updated_by = v_me, updated_at = now() WHERE id;
  PERFORM private.log_audit(v_me, 'STAFF_SECOND_STEP_RULE', 'staff_security', NULL, jsonb_build_object('required', p_required IS TRUE));
  RETURN p_required IS TRUE;
END $$;

------------------------------------------------------------------ 3. sealed data
ALTER TABLE public.ride_payout_accounts ADD COLUMN upi_hint TEXT;
ALTER TABLE public.ride_payments ADD COLUMN payout_upi_hint TEXT;
ALTER TABLE public.ride_documents ADD COLUMN doc_number_hint TEXT, ADD COLUMN doc_number_hash TEXT;
CREATE INDEX ride_documents_number_hash ON public.ride_documents (doc_number_hash) WHERE doc_number_hash IS NOT NULL;
-- enc:v<key version>:<96-bit nonce>:<text and tag>. NOT VALID: refuses new plain text at once; the few old values are sealed by ridemate_private and checked then.
CREATE FUNCTION private.is_sealed(p TEXT) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$ SELECT p IS NULL OR (length(p) < 800 AND p ~ '^enc:v[0-9]{1,4}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{24,}$'); $$;
ALTER TABLE public.ride_payout_accounts DROP CONSTRAINT IF EXISTS ride_payout_accounts_upi_id_check; -- the form of a UPI ID is checked before it is sealed
ALTER TABLE public.ride_payout_accounts ADD CONSTRAINT ride_payout_accounts_sealed CHECK (private.is_sealed(upi_id)) NOT VALID;
ALTER TABLE public.ride_payments ADD CONSTRAINT ride_payments_sealed CHECK (private.is_sealed(payout_upi)) NOT VALID;
ALTER TABLE public.ride_documents DROP CONSTRAINT IF EXISTS ride_documents_doc_number_check; -- 5 to 24 characters: check_ride_upload and the upload function look at the number itself
ALTER TABLE public.ride_documents ADD CONSTRAINT ride_documents_sealed CHECK (private.is_sealed(doc_number)) NOT VALID;

-- The keys are made inside the vault and never leave it, except to an Edge Function with the service key. The vault itself is
-- encrypted with a key that Supabase keeps outside the database, so a copy of the tables alone cannot be read.
CREATE FUNCTION private.add_ride_data_key() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_next INTEGER;
BEGIN
  SELECT coalesce(max(substring(name from '[0-9]+$')::integer), 0) + 1 INTO v_next FROM vault.secrets WHERE name ~ '^ride_data_key_v[0-9]+$';
  PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'ride_data_key_v' || v_next, 'AES-256-GCM key for sealed RideMate fields. Never delete it while a value still uses it.');
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'ride_lookup_key') THEN PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'ride_lookup_key', 'HMAC key that finds a licence number used twice'); END IF;
  RETURN v_next;
END $$;
CREATE FUNCTION public.get_ride_data_keys() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  RETURN jsonb_build_object('keys', (SELECT jsonb_object_agg(substring(name from '[0-9]+$'), decrypted_secret) FROM vault.decrypted_secrets WHERE name ~ '^ride_data_key_v[0-9]+$'),
    'lookup', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ride_lookup_key'));
END $$;
DO $$ BEGIN IF to_regclass('vault.secrets') IS NOT NULL THEN IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'ride_data_key_v1') THEN PERFORM private.add_ride_data_key(); END IF; END IF; END $$;

DROP FUNCTION public.save_ride_payout_account(TEXT, TEXT);
CREATE FUNCTION public.save_ride_payout_account(p_name TEXT, p_upi TEXT, p_hint TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_old public.ride_payout_accounts%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT private.ride_access_allowed() THEN RAISE EXCEPTION 'FORBIDDEN: Verified membership required' USING ERRCODE = 'P0001'; END IF;
  IF length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 80 OR p_upi IS NULL OR NOT private.is_sealed(p_upi) OR coalesce(p_hint, '') !~ '^.{1,2}•••@[A-Za-z][A-Za-z0-9]{1,63}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Enter the account holder name and a valid UPI ID' USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.need_identity();
  SELECT * INTO v_old FROM public.ride_payout_accounts WHERE user_id = auth.uid() FOR UPDATE;
  INSERT INTO public.ride_payout_accounts (user_id, account_name, upi_id, upi_hint) VALUES (auth.uid(), trim(p_name), p_upi, p_hint)
  ON CONFLICT (user_id) DO UPDATE SET account_name = EXCLUDED.account_name, upi_id = EXCLUDED.upi_id, upi_hint = EXCLUDED.upi_hint, updated_at = now();
  PERFORM private.ride_audit(auth.uid(), CASE WHEN v_old.user_id IS NULL THEN 'ADD_PAYOUT_ACCOUNT' ELSE 'CHANGE_PAYOUT_ACCOUNT' END, 'ride_payout_accounts', auth.uid(), 'payout_account', v_old.upi_hint, p_hint, NULL);
  IF v_old.user_id IS NOT NULL THEN
    PERFORM private.ride_notify(auth.uid(), 'PAYOUT_ACCOUNT_CHANGED', 'Your UPI ID was changed', 'Your share of the cost is now sent to ' || p_hint || '. If this was not you, change your password and write to us at once.', '/customer/ridemate/payments?as=driver', 'payout-account:' || gen_random_uuid()::text);
  END IF;
  RETURN jsonb_build_object('saved', true, 'hint', p_hint);
END $$;

-- For the reviewer who sends the money: the sealed UPI ID, and a note in the audit log that it was opened.
CREATE FUNCTION public.open_ride_payout_upi(p_payment_id UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_p RECORD;
BEGIN
  PERFORM private.require_ride_admin();
  PERFORM private.need_identity(60);
  SELECT p.driver_id, p.state, a.upi_id INTO v_p FROM public.ride_payments p JOIN public.ride_payout_accounts a ON a.user_id = p.driver_id WHERE p.id = p_payment_id AND p.state = 'payout_due';
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: No payout is due' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.ride_audit(v_p.driver_id, 'OPEN_PAYOUT_UPI', 'ride_payments', p_payment_id, 'payout_account', NULL, NULL, NULL);
  RETURN jsonb_build_object('sealed', v_p.upi_id, 'owner', v_p.driver_id, 'ref', md5(v_p.upi_id));
END $$;

-- What is still plain or uses an older key, and the way to put the sealed value in its place. Only for the Edge Function.
CREATE FUNCTION public.list_ride_unsealed(p_current INTEGER) RETURNS TABLE (kind TEXT, id UUID, owner UUID, value TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  (SELECT 'upi', a.user_id, a.user_id, a.upi_id FROM public.ride_payout_accounts a WHERE a.upi_id NOT LIKE 'enc:v' || p_current || ':%' LIMIT 200)
  UNION ALL (SELECT 'paid', p.id, p.driver_id, p.payout_upi FROM public.ride_payments p WHERE p.payout_upi NOT LIKE 'enc:v' || p_current || ':%' LIMIT 200)
  UNION ALL (SELECT 'licence', d.id, d.owner_id, d.doc_number FROM public.ride_documents d WHERE d.doc_number NOT LIKE 'enc:v' || p_current || ':%' LIMIT 200);
$$;
CREATE FUNCTION public.put_ride_sealed(p_kind TEXT, p_id UUID, p_old TEXT, p_new TEXT, p_hint TEXT, p_hash TEXT DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF p_new IS NULL OR NOT private.is_sealed(p_new) THEN RAISE EXCEPTION 'VALIDATION_ERROR: Not sealed' USING ERRCODE = 'P0001'; END IF;
  -- "= p_old": a value that changed in the meantime is left alone and comes again in the next round.
  IF p_kind = 'upi' THEN UPDATE public.ride_payout_accounts SET upi_id = p_new, upi_hint = p_hint WHERE user_id = p_id AND upi_id = p_old;
  ELSIF p_kind = 'paid' THEN UPDATE public.ride_payments SET payout_upi = p_new, payout_upi_hint = p_hint WHERE id = p_id AND payout_upi = p_old;
  ELSIF p_kind = 'licence' THEN UPDATE public.ride_documents SET doc_number = p_new, doc_number_hint = p_hint, doc_number_hash = p_hash WHERE id = p_id AND doc_number = p_old;
  ELSE RAISE EXCEPTION 'VALIDATION_ERROR: Unknown kind' USING ERRCODE = 'P0001'; END IF;
  RETURN FOUND;
END $$;

------------------------------------------------------------------ changes inside existing functions
-- Each piece of text must be there exactly once, or the whole migration stops.
CREATE FUNCTION pg_temp.change(p_name TEXT, p_old TEXT, p_new TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_oid OID; v_def TEXT;
BEGIN
  SELECT p.oid INTO STRICT v_oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname || '.' || p.proname = p_name;
  v_def := pg_get_functiondef(v_oid);
  IF (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 THEN RAISE EXCEPTION '% does not contain exactly once: %', p_name, p_old; END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $$;
DO $$
DECLARE f TEXT;
BEGIN
  -- sealed values
  PERFORM pg_temp.change('private.check_ride_upload', 'v_type TEXT := nullif(p->>''doc_type'', ''''); v_number TEXT := nullif(upper(', 'v_type TEXT := nullif(p->>''doc_type'', ''''); v_sealed BOOLEAN := coalesce(p->>''doc_number'', '''') LIKE ''enc:%''; v_number TEXT := CASE WHEN p->>''doc_number'' LIKE ''enc:%'' THEN p->>''doc_number'' END; v_plain TEXT := nullif(upper(');
  PERFORM pg_temp.change('private.check_ride_upload', 'IF v_number IS NULL OR v_number !~ ''^[A-Z]{2}[A-Z0-9]{7,16}$'' THEN', 'v_number := coalesce(v_number, v_plain); IF v_number IS NULL OR NOT (CASE WHEN v_sealed THEN private.is_sealed(v_number) ELSE v_number ~ ''^[A-Z]{2}[A-Z0-9]{7,16}$'' END) THEN');
  PERFORM pg_temp.change('public.save_ride_upload', 'doc_type, doc_number, licence_classes,', 'doc_type, doc_number, doc_number_hint, doc_number_hash, licence_classes,');
  PERFORM pg_temp.change('public.save_ride_upload', 'v_d->>''doc_number'', CASE', 'v_d->>''doc_number'', CASE WHEN v_d->>''doc_number'' IS NOT NULL THEN left(p_details->>''doc_number_hint'', 40) END, CASE WHEN v_d->>''doc_number'' IS NOT NULL THEN left(p_details->>''doc_number_hash'', 64) END, CASE');
  PERFORM pg_temp.change('public.get_ride_admin_member', '''number'', d.doc_number,', '''number'', d.doc_number_hint,');
  PERFORM pg_temp.change('public.get_ride_admin_member', 'o.doc_number = d.doc_number', 'o.doc_number_hash = d.doc_number_hash');
  PERFORM pg_temp.change('public.open_ride_document', '''mime_type'', v_d.mime_type)', '''mime_type'', v_d.mime_type, ''number'', v_d.doc_number, ''owner'', v_d.owner_id)');
  PERFORM pg_temp.change('public.get_ride_admin_payments', '''payout_upi'', coalesce(p.payout_upi, a.upi_id),', '''payout_upi'', coalesce(p.payout_upi_hint, a.upi_hint, CASE WHEN a.user_id IS NOT NULL THEN ''saved'' END),');
  PERFORM pg_temp.change('public.mark_ride_payout_done', 'v_utr TEXT := upper(trim(coalesce(p_utr, '''')));', 'v_utr TEXT := upper(trim(coalesce(p_utr, ''''))); v_a public.ride_payout_accounts%ROWTYPE;');
  PERFORM pg_temp.change('public.mark_ride_payout_done', 'IF p_paise IS DISTINCT FROM private.ride_payable_paise(v_p) OR coalesce(trim(p_upi), '''') = '''' THEN', 'SELECT * INTO v_a FROM public.ride_payout_accounts WHERE user_id = v_p.driver_id;
  IF md5(v_a.upi_id) IS DISTINCT FROM p_upi THEN RAISE EXCEPTION ''PAYMENT_CHANGED: The UPI ID has changed. Show it again before you send money'' USING ERRCODE = ''P0001''; END IF;
  IF p_paise IS DISTINCT FROM private.ride_payable_paise(v_p) THEN');
  PERFORM pg_temp.change('public.mark_ride_payout_done', 'payout_upi = trim(p_upi),', 'payout_upi = v_a.upi_id, payout_upi_hint = v_a.upi_hint,');
  PERFORM pg_temp.change('public.mark_ride_payout_done', '''upi'', trim(p_upi))', '''upi'', v_a.upi_hint)');
  -- sensitive actions
  FOREACH f IN ARRAY ARRAY['set_ride_payment_mode', 'set_ride_payment_timing', 'set_ride_payment_tester', 'set_ride_feature_flag', 'set_ride_compliance_item', 'set_ride_platform_fee', 'set_ride_contribution_rates', 'set_ride_fare_rules',
    'mark_ride_payout_done', 'resolve_ride_payment', 'decide_ride_fraud_claim', 'mark_ride_fraud_claim_paid', 'set_ride_fraud_maximum', 'suspend_ride_member', 'reinstate_ride_member', 'take_ride_account_action', 'lift_ride_account_action', 'decide_ride_appeal',
    'update_my_payment_details', 'update_agency_settings'] LOOP
    PERFORM pg_temp.change('public.' || f, E'\nBEGIN\n', E'\nBEGIN\n  PERFORM private.need_identity();\n');
  END LOOP;
  FOREACH f IN ARRAY ARRAY['review_ride_document', 'review_ride_membership', 'review_ride_vehicle'] LOOP -- a reviewer checks many papers in a row
    PERFORM pg_temp.change('public.' || f, E'\nBEGIN\n', E'\nBEGIN\n  PERFORM private.need_identity(60);\n');
  END LOOP;
END $$;

------------------------------------------------------------------ 4. limits
CREATE TABLE public.usage_limits (name TEXT PRIMARY KEY, per_day INTEGER NOT NULL CHECK (per_day > 0), what TEXT NOT NULL);
ALTER TABLE public.usage_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.usage_limits FROM PUBLIC, anon, authenticated;
INSERT INTO public.usage_limits VALUES ('travel_requests', 20, 'Train, bus and flight requests of one customer'), ('rides', 20, 'New rides of one driver'), ('ride_bookings', 40, 'Seat requests of one passenger'), ('payout_changes', 5, 'Changes of the UPI ID of one driver');

CREATE FUNCTION private.limit_rows() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_who UUID := (to_jsonb(NEW)->>TG_ARGV[1])::uuid; v_n BIGINT; v_max INTEGER := (SELECT per_day FROM public.usage_limits WHERE name = TG_ARGV[0]);
BEGIN
  IF v_max IS NULL OR v_who IS NULL OR auth.uid() IS NULL THEN RETURN NEW; END IF; -- only what people send themselves
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(TG_ARGV[0] || ':' || v_who::text, 0));
  EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I = $1 AND created_at > now() - interval ''24 hours''', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[1]) INTO v_n USING v_who;
  IF v_n >= v_max THEN RAISE EXCEPTION 'TOO_MANY_REQUESTS: You have reached the limit for today. Try again tomorrow or write to us' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER limit_rows BEFORE INSERT ON public.rides FOR EACH ROW EXECUTE FUNCTION private.limit_rows('rides', 'rider_id');
CREATE TRIGGER limit_rows BEFORE INSERT ON public.ride_bookings FOR EACH ROW EXECUTE FUNCTION private.limit_rows('ride_bookings', 'passenger_id');
DO $$
BEGIN
  PERFORM pg_temp.change('private.limit_booking_requests', '>= 20 THEN', '>= (SELECT l.per_day FROM public.usage_limits l WHERE l.name = ''travel_requests'') THEN');
  PERFORM pg_temp.change('private.limit_booking_requests', 'TOO_MANY_REQUESTS: 20 requests in 24 hours', 'TOO_MANY_REQUESTS: The limit for 24 hours is reached');
  PERFORM pg_temp.change('public.save_ride_payout_account', '  SELECT * INTO v_old', '  IF (SELECT count(*) FROM public.ride_verification_audit WHERE target_user_id = auth.uid() AND action = ''CHANGE_PAYOUT_ACCOUNT'' AND created_at > now() - interval ''24 hours'') >= (SELECT per_day FROM public.usage_limits WHERE name = ''payout_changes'') THEN
    RAISE EXCEPTION ''TOO_MANY_REQUESTS: The UPI ID was changed often today. Try again tomorrow or write to us'' USING ERRCODE = ''P0001'';
  END IF;
  SELECT * INTO v_old');
END $$;

------------------------------------------------------------------ who may call what
REVOKE ALL ON FUNCTION private.has_second_step(UUID), private.staff_state(), private.identity_confirmed(INTEGER), private.need_identity(INTEGER), private.add_ride_data_key(), private.limit_rows() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_staff_session(), public.confirm_my_identity(), public.get_staff_security(), public.create_staff_recovery_codes(), public.use_staff_recovery_code(TEXT), public.set_staff_second_step_rule(BOOLEAN),
  public.save_ride_payout_account(TEXT, TEXT, TEXT), public.open_ride_payout_upi(UUID), public.get_ride_data_keys(), public.list_ride_unsealed(INTEGER), public.put_ride_sealed(TEXT, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.my_staff_session(), public.confirm_my_identity(), public.get_staff_security(), public.create_staff_recovery_codes(), public.use_staff_recovery_code(TEXT), public.set_staff_second_step_rule(BOOLEAN),
  public.save_ride_payout_account(TEXT, TEXT, TEXT), public.open_ride_payout_upi(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_ride_data_keys(), public.list_ride_unsealed(INTEGER), public.put_ride_sealed(TEXT, UUID, TEXT, TEXT, TEXT, TEXT), public.my_staff_session() TO service_role;
GRANT EXECUTE ON FUNCTION private.is_sealed(TEXT) TO authenticated, service_role;
