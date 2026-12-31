-- Phase 8, part 3. No customer data is changed or deleted by this file.
-- 1. System health also watches security, back-ups and every limit in three steps (70, 85 and 95 percent).
-- 2. A member can load a copy of the own data, and a Super Admin can delete what is no longer needed, with the reasons for what has to stay.

-- All old values were sealed on 31 December 2026, so the rule now covers old rows as well.
ALTER TABLE public.ride_payout_accounts VALIDATE CONSTRAINT ride_payout_accounts_sealed;
ALTER TABLE public.ride_payments VALIDATE CONSTRAINT ride_payments_sealed;
ALTER TABLE public.ride_documents VALIDATE CONSTRAINT ride_documents_sealed;

------------------------------------------------------------------ 1. what is watched
-- Refusals that only an Edge Function sees. A number per hour: a flood cannot fill the table, and nobody is named.
CREATE TABLE private.security_counts (kind TEXT NOT NULL CHECK (kind IN ('bad_payment_signature', 'staff_refused')), hour TIMESTAMPTZ NOT NULL, n INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (kind, hour));
-- Browsers in which an administrator has signed in before. Only a fingerprint of the browser name.
CREATE TABLE private.staff_browsers (user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, browser TEXT NOT NULL, first_seen TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, browser));
-- Back-ups are made outside of Supabase, so somebody has to say that one was made.
CREATE TABLE private.ride_backups (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, made_on DATE NOT NULL, sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'), restored BOOLEAN NOT NULL, recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL, recorded_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE private.ride_files_to_erase (path TEXT PRIMARY KEY, added_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE private.security_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.staff_browsers ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ride_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ride_files_to_erase ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.security_counts, private.staff_browsers, private.ride_backups, private.ride_files_to_erase FROM PUBLIC, anon, authenticated;

INSERT INTO public.usage_limits (name, per_day, what) VALUES ('staff_documents', 200, 'Documents one administrator opens before the Super Admins are told'), ('staff_upi', 50, 'UPI IDs one administrator opens before the Super Admins are told'),
  ('notices', 150, 'Notices to one member before the Super Admins are told');

CREATE FUNCTION public.count_security_event(p_kind TEXT) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO private.security_counts (kind, hour) VALUES (p_kind, date_trunc('hour', now())) ON CONFLICT (kind, hour) DO UPDATE SET n = private.security_counts.n + 1;
$$;

CREATE FUNCTION private.browser_name(p TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT md5(regexp_replace(coalesce(p, ''), '[0-9._]+', '', 'g')) $$; -- an update of the browser is not a new browser
INSERT INTO private.staff_browsers (user_id, browser) SELECT DISTINCT s.user_id, private.browser_name(s.user_agent) FROM auth.sessions s JOIN public.user_roles r ON r.user_id = s.user_id AND r.role = 'admin';

-- 0, 70, 85 or 95
CREATE FUNCTION private.quota_step(p_used NUMERIC, p_limit NUMERIC) RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_used >= 0.95 * p_limit THEN 95 WHEN p_used >= 0.85 * p_limit THEN 85 WHEN p_used >= 0.7 * p_limit THEN 70 ELSE 0 END $$;

CREATE FUNCTION private.ride_security_facts() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_day TIMESTAMPTZ := now() - interval '1 day';
BEGIN
  RETURN jsonb_build_object(
    'staff', (SELECT count(*) FROM public.user_roles WHERE role = 'admin'),
    'staff_without_app', (SELECT count(*) FROM public.user_roles r WHERE r.role = 'admin' AND NOT private.has_second_step(r.user_id)),
    'staff_sessions', (SELECT count(*) FROM auth.sessions s JOIN public.user_roles r ON r.user_id = s.user_id AND r.role = 'admin'),
    'staff_refused', (SELECT coalesce(sum(n), 0) FROM private.security_counts WHERE kind = 'staff_refused' AND hour > v_day),
    'bad_signatures', (SELECT coalesce(sum(n), 0) FROM private.security_counts WHERE kind = 'bad_payment_signature' AND hour > v_day),
    'bad_codes', (SELECT count(*) FROM public.audit_logs WHERE action = 'STAFF_RECOVERY_REFUSED' AND created_at > v_day),
    'recovery_used', (SELECT count(*) FROM public.audit_logs WHERE action = 'STAFF_RECOVERY_USED' AND created_at > v_day),
    'settings_changed', (SELECT count(*) FROM public.ride_admin_audit WHERE created_at > v_day),
    'documents_opened', (SELECT count(*) FROM public.ride_verification_audit WHERE action = 'OPEN_DOCUMENT' AND created_at > v_day),
    'curious', (SELECT count(*) FROM (SELECT 1 FROM public.ride_verification_audit WHERE action IN ('OPEN_DOCUMENT', 'OPEN_PAYOUT_UPI') AND created_at > v_day GROUP BY actor_id, action
      HAVING count(*) > (SELECT l.per_day FROM public.usage_limits l WHERE l.name = CASE action WHEN 'OPEN_DOCUMENT' THEN 'staff_documents' ELSE 'staff_upi' END)) x),
    'at_limit', (SELECT count(*) FROM (SELECT rider_id AS who FROM public.rides WHERE created_at > v_day GROUP BY 1 HAVING count(*) >= (SELECT per_day FROM public.usage_limits WHERE name = 'rides')
      UNION SELECT passenger_id FROM public.ride_bookings WHERE created_at > v_day GROUP BY 1 HAVING count(*) >= (SELECT per_day FROM public.usage_limits WHERE name = 'ride_bookings')
      UNION SELECT customer_id FROM public.bookings WHERE created_at > v_day GROUP BY 1 HAVING count(*) >= (SELECT per_day FROM public.usage_limits WHERE name = 'travel_requests')) x),
    'flooded', (SELECT count(*) FROM (SELECT 1 FROM public.ride_notifications WHERE created_at > v_day GROUP BY user_id HAVING count(*) > (SELECT per_day FROM public.usage_limits WHERE name = 'notices')) x),
    'backup', (SELECT jsonb_build_object('made_on', b.made_on, 'restored', b.restored, 'tested_on', (SELECT max(t.made_on) FROM private.ride_backups t WHERE t.restored)) FROM private.ride_backups b ORDER BY b.made_on DESC, b.id DESC LIMIT 1));
END $$;

-- What is wrong. level: the colour on the page. step: how full a limit is. tell: how often the Super Admins hear about it, if at all.
DROP FUNCTION private.ride_health_problems(JSONB);
CREATE FUNCTION private.ride_health_problems(f JSONB) RETURNS TABLE (key TEXT, level TEXT, detail TEXT, step INTEGER, tell TEXT) LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH s AS (SELECT f->'security' AS s), limits (key, used, max, unit, often) AS (VALUES
    ('connections', (f#>>'{database,connections}')::numeric, (f#>>'{database,connections_max}')::numeric, '', 'day'), ('geo_quota', (f#>>'{geo,credits}')::numeric, (f#>>'{geo,limit}')::numeric, '', 'day'),
    ('email_quota', (f#>>'{email,tickets_sent}')::numeric + (f#>>'{email,rides_sent}')::numeric, (f#>>'{email,limit}')::numeric, '', 'day'), ('live_quota', (f->>'live_members')::numeric, 200, '', 'day'),
    ('database_size', round((f#>>'{database,bytes}')::numeric / 1048576), 500, ' MB', 'week'), ('storage_size', round((f#>>'{storage,bytes}')::numeric / 1048576), 1000, ' MB', 'week'))
  SELECT 'function_down', 'red', x->>'name', NULL::integer, 'day' FROM jsonb_array_elements(f->'functions') x WHERE (x->>'silent')::boolean OR (x->>'status')::int = 404 OR (x->>'status')::int >= 500
  UNION ALL SELECT 'job_failed', 'red', x->>'name', NULL, 'day' FROM jsonb_array_elements(f->'jobs') x WHERE (x->>'active')::boolean AND x->>'last_status' = 'failed'
  UNION ALL SELECT 'job_late', 'red', x->>'name', NULL, 'day' FROM jsonb_array_elements(f->'jobs') x WHERE (x->>'late')::boolean
  UNION ALL SELECT 'job_off', 'amber', x->>'name', NULL, NULL FROM jsonb_array_elements(f->'jobs') x WHERE NOT (x->>'active')::boolean
  UNION ALL SELECT 'calls_failing', 'red', (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int || ' of ' || ((f#>>'{calls,ok}')::int + (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int), NULL, 'day' WHERE (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int > greatest(5, 0.1 * ((f#>>'{calls,ok}')::int + (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int))
  UNION ALL SELECT 'refund_waiting', 'red', f#>>'{payments,refund_due}', NULL, 'day' WHERE (f#>>'{payments,oldest_refund}')::timestamptz < now() - interval '3 days'
  UNION ALL SELECT 'email_waiting', 'red', f#>>'{email,waiting}', NULL, 'day' WHERE (f#>>'{email,oldest_waiting}')::timestamptz < now() - interval '1 hour'
  UNION ALL SELECT 'geo_paused', 'red', NULL, NULL, 'day' WHERE (f#>>'{geo,paused}')::boolean
  -- Limits of a day are only told when they are nearly reached. Database and files grow slowly, so the first step is told too, once a week.
  UNION ALL SELECT l.key, CASE WHEN q.step = 95 THEN 'red' ELSE 'amber' END, l.used || ' of ' || l.max || l.unit || ', over ' || q.step || '%', q.step, CASE WHEN l.often = 'week' OR q.step >= 85 THEN l.often END
    FROM limits l CROSS JOIN LATERAL (SELECT private.quota_step(l.used, l.max) AS step) q WHERE q.step > 0
  UNION ALL SELECT 'email_failed', 'amber', n::text, NULL, NULL FROM (SELECT (f#>>'{email,tickets_failed}')::int + coalesce((SELECT sum((x->>'n')::int) FROM jsonb_array_elements(f#>'{notices,failures}') x WHERE x->>'channel' = 'email'), 0) AS n) q WHERE n > 0
  UNION ALL SELECT 'payout_waiting', 'amber', f#>>'{payments,payout_due}', NULL, NULL WHERE (f#>>'{payments,oldest_payout}')::timestamptz < now() - interval '2 days'
  UNION ALL SELECT 'payment_hold', 'amber', f#>>'{payments,on_hold}', NULL, NULL WHERE (f#>>'{payments,on_hold}')::int > 0
  -- Security
  UNION ALL SELECT 'recovery_used', 'red', s->>'recovery_used', NULL, 'day' FROM s WHERE (s->>'recovery_used')::int > 0
  UNION ALL SELECT 'bad_codes', 'red', s->>'bad_codes', NULL, 'day' FROM s WHERE (s->>'bad_codes')::int >= 3
  UNION ALL SELECT 'bad_signatures', CASE WHEN (s->>'bad_signatures')::int >= 10 THEN 'red' ELSE 'amber' END, s->>'bad_signatures', NULL, CASE WHEN (s->>'bad_signatures')::int >= 10 THEN 'day' END FROM s WHERE (s->>'bad_signatures')::int > 0
  UNION ALL SELECT 'staff_refused', 'amber', s->>'staff_refused', NULL, 'day' FROM s WHERE (s->>'staff_refused')::int >= 20
  UNION ALL SELECT 'staff_curious', 'red', s->>'curious', NULL, 'day' FROM s WHERE (s->>'curious')::int > 0
  UNION ALL SELECT 'at_limit', 'amber', s->>'at_limit', NULL, NULL FROM s WHERE (s->>'at_limit')::int > 0
  UNION ALL SELECT 'notice_flood', 'amber', s->>'flooded', NULL, 'day' FROM s WHERE (s->>'flooded')::int > 0
  UNION ALL SELECT 'staff_no_app', 'amber', (s->>'staff_without_app') || ' of ' || (s->>'staff'), NULL, NULL FROM s WHERE (s->>'staff_without_app')::int > 0
  UNION ALL SELECT 'backup_old', 'amber', s#>>'{backup,made_on}', NULL, 'week' FROM s WHERE coalesce((s#>>'{backup,made_on}')::date, '-infinity') < private.ist_today() - 8
$$;

CREATE OR REPLACE FUNCTION private.watch_ride_health() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v INTEGER; v_new RECORD;
BEGIN
  PERFORM private.read_ride_probes();
  WITH bad AS (SELECT p.key, max(p.step) AS step, max(p.tell) AS tell, string_agg(p.detail, ', ' ORDER BY p.detail) AS detail FROM private.ride_health_problems(private.ride_health_facts()) p WHERE p.tell IS NOT NULL GROUP BY 1),
    told AS (SELECT private.ride_notify(r.user_id, 'SYSTEM_ALERT', 'RideMate needs your attention', CASE b.key
        WHEN 'function_down' THEN 'A server function does not answer: ' WHEN 'job_failed' THEN 'A scheduled job failed: ' WHEN 'job_late' THEN 'A scheduled job has stopped running: ' WHEN 'calls_failing' THEN 'Many calls to the server functions fail: '
        WHEN 'refund_waiting' THEN 'Refunds are waiting for more than 3 days: ' WHEN 'email_waiting' THEN 'E-mails are waiting for more than an hour: ' WHEN 'connections' THEN 'The database has few free connections: ' WHEN 'geo_paused' THEN 'The map service is paused'
        WHEN 'geo_quota' THEN 'The daily limit of the map service is close: ' WHEN 'email_quota' THEN 'The daily limit of e-mails is close: ' WHEN 'live_quota' THEN 'The limit of live pages is close: ' WHEN 'database_size' THEN 'The database is filling up: ' WHEN 'storage_size' THEN 'The file storage is filling up: '
        WHEN 'recovery_used' THEN 'Somebody signed in as administrator with a recovery code. Was it one of you? Number: ' WHEN 'bad_codes' THEN 'Wrong recovery codes were entered for an administrator: ' WHEN 'bad_signatures' THEN 'Messages with a wrong payment signature arrived: '
        WHEN 'staff_refused' THEN 'Many attempts to use administrator functions were refused: ' WHEN 'staff_curious' THEN 'An administrator opened unusually many private records today. Number of cases: ' WHEN 'notice_flood' THEN 'Members received unusually many notices: '
        WHEN 'backup_old' THEN 'There is no back-up of the last 8 days. Last one: ' ELSE 'A problem was found: ' END || coalesce(left(b.detail, 200), CASE b.key WHEN 'backup_old' THEN 'none' ELSE '' END)
        || '. Open System health to see what to do.', '/admin/ridemate?section=health', 'health:' || b.key || coalesce(':' || b.step, '') || ':' || CASE b.tell WHEN 'week' THEN to_char(private.ist_today(), 'IYYY-"W"IW') ELSE private.ist_today()::text END) AS ok
      FROM bad b CROSS JOIN public.ride_reviewers r WHERE r.is_super_admin)
  SELECT count(*) FILTER (WHERE ok) INTO v FROM told;
  -- An administrator signed in from a browser that was never used before: only that person can say whether this is right.
  FOR v_new IN INSERT INTO private.staff_browsers (user_id, browser) SELECT DISTINCT s.user_id, private.browser_name(s.user_agent) FROM auth.sessions s JOIN public.user_roles u ON u.user_id = s.user_id AND u.role = 'admin'
      ON CONFLICT DO NOTHING RETURNING user_id, browser LOOP
    IF EXISTS (SELECT 1 FROM private.staff_browsers b WHERE b.user_id = v_new.user_id AND b.browser <> v_new.browser AND b.first_seen < now()) THEN
      v := v + private.ride_notify(v_new.user_id, 'SYSTEM_ALERT', 'New sign-in to your administrator account', 'Your account was opened in a browser that you have not used before. If it was you, nothing needs to be done. If not, change your password now and sign out everywhere under Sign-in security.', '/admin/security', 'browser:' || v_new.browser)::int;
    END IF;
  END LOOP;
  DELETE FROM private.security_counts WHERE hour < now() - interval '180 days';
  PERFORM private.probe_ride_functions();
  RETURN v;
END $$;

CREATE FUNCTION public.record_ride_backup(p_made_on DATE, p_sha256 TEXT, p_restored BOOLEAN) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin();
BEGIN
  IF p_made_on IS NULL OR p_made_on > private.ist_today() OR lower(trim(coalesce(p_sha256, ''))) !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'VALIDATION_ERROR: Enter the day and the 64 characters that the back-up tool shows' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO private.ride_backups (made_on, sha256, restored, recorded_by) VALUES (p_made_on, lower(trim(p_sha256)), p_restored IS TRUE, v_me);
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_me, 'RECORD_BACKUP', 'backup', jsonb_build_object('made_on', p_made_on, 'restored', p_restored IS TRUE));
END $$;

CREATE OR REPLACE FUNCTION pg_temp.change(p_name TEXT, p_old TEXT, p_new TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_oid OID; v_def TEXT;
BEGIN
  SELECT p.oid INTO STRICT v_oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname || '.' || p.proname = p_name;
  v_def := pg_get_functiondef(v_oid);
  IF (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 THEN RAISE EXCEPTION '% does not contain exactly once: %', p_name, p_old; END IF;
  EXECUTE replace(v_def, p_old, p_new);
END $$;
DO $$
BEGIN
  PERFORM pg_temp.change('private.ride_health_facts', 'jsonb_build_object(''at'', now(),', 'jsonb_build_object(''at'', now(), ''security'', private.ride_security_facts(),');
  PERFORM pg_temp.change('private.probe_ride_functions', '''ridemate_evidence'',', '''ridemate_evidence'', ''ridemate_private'',');
  -- Files of a person whose data was deleted go in the next night, whether or not the general clean-up is on.
  PERFORM pg_temp.change('public.claim_ride_files', 'g.cleanup_enabled) LIMIT 100)', 'g.cleanup_enabled) UNION SELECT e.path FROM private.ride_files_to_erase e LIMIT 100)');
  PERFORM pg_temp.change('public.mark_ride_files_deleted', E'BEGIN\n', E'BEGIN\n  DELETE FROM private.ride_files_to_erase WHERE path = ANY (p_paths);\n');
END $$;

------------------------------------------------------------------ 2. rights of the member
-- A copy of the own data. Only the own rows, never the name, phone, message or rating author of somebody else.
CREATE FUNCTION public.export_my_ride_data() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := auth.uid();
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.need_identity();
  RETURN jsonb_build_object('made_at', now(),
    'account', (SELECT jsonb_build_object('email', u.email, 'created_at', u.created_at, 'full_name', p.full_name, 'phone', p.phone) FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = v_me),
    'membership', (SELECT to_jsonb(m) - 'id' - 'profile_photo_path' FROM public.ride_members m WHERE m.user_id = v_me),
    'student', (SELECT to_jsonb(s) FROM public.ride_student_profiles s WHERE s.user_id = v_me),
    'emergency_contacts', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'phone', c.phone)), '[]') FROM public.ride_emergency_contacts c WHERE c.user_id = v_me),
    'saved_places', (SELECT coalesce(jsonb_agg(to_jsonb(s) - 'user_id'), '[]') FROM public.ride_saved_places s WHERE s.user_id = v_me), 'saved_routes', (SELECT coalesce(jsonb_agg(to_jsonb(s) - 'user_id'), '[]') FROM public.ride_saved_routes s WHERE s.user_id = v_me),
    'vehicles', (SELECT coalesce(jsonb_agg(to_jsonb(v) - 'verified_by' - 'photo_code' - 'photo_code_expires_at'), '[]') FROM public.ride_vehicles v WHERE v.owner_id = v_me),
    'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', d.doc_category, 'side', d.side, 'type', d.doc_type, 'number_ends_with', d.doc_number_hint, 'status', d.status, 'valid_until', d.expires_at, 'sent_at', d.created_at, 'decided_at', d.reviewed_at, 'reason', d.rejection_reason, 'picture_deleted_at', d.file_deleted_at) ORDER BY d.created_at), '[]') FROM public.ride_documents d WHERE d.owner_id = v_me),
    'upi_ends_with', (SELECT a.upi_hint FROM public.ride_payout_accounts a WHERE a.user_id = v_me),
    'rides_offered', (SELECT coalesce(jsonb_agg(to_jsonb(r) - 'pickup_point' - 'destination_point' - 'review_note' ORDER BY r.created_at), '[]') FROM public.rides r WHERE r.rider_id = v_me),
    'seats_booked', (SELECT coalesce(jsonb_agg(to_jsonb(b) - 'idempotency_key' ORDER BY b.created_at), '[]') FROM public.ride_bookings b WHERE b.passenger_id = v_me),
    'ride_requests', (SELECT coalesce(jsonb_agg(to_jsonb(q) - 'pickup_point' - 'destination_point' ORDER BY q.created_at), '[]') FROM public.ride_passenger_requests q WHERE q.passenger_id = v_me),
    'payments', (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_id', p.booking_id, 'as', CASE WHEN p.passenger_id = v_me THEN 'passenger' ELSE 'driver' END, 'amount_paise', CASE WHEN p.passenger_id = v_me THEN p.amount_paise ELSE p.payout_paise END, 'state', p.state, 'paid_at', p.paid_at, 'refunded_paise', p.refunded_paise, 'payout_at', p.payout_at) ORDER BY p.created_at), '[]') FROM public.ride_payments p WHERE v_me IN (p.passenger_id, p.driver_id)),
    'messages_sent', (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_id', m.booking_id, 'text', m.body, 'at', m.created_at) ORDER BY m.created_at), '[]') FROM public.ride_messages m WHERE m.sender_id = v_me),
    'reviews_written', (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_id', w.booking_id, 'rating', w.rating, 'comment', w.comment, 'at', w.created_at)), '[]') FROM public.ride_reviews w WHERE w.reviewer_id = v_me),
    'complaints_sent', (SELECT coalesce(jsonb_agg(jsonb_build_object('reference', s.report_reference, 'category', s.category, 'details', s.details, 'status', s.status, 'outcome', s.outcome, 'at', s.created_at)), '[]') FROM public.ride_safety_reports s WHERE s.reporter_id = v_me),
    'account_decisions', (SELECT coalesce(jsonb_agg(jsonb_build_object('reference', a.action_reference, 'decision', a.action, 'reason', a.reason, 'at', a.created_at, 'until', a.ends_at, 'ended_at', a.lifted_at)), '[]') FROM public.ride_account_actions a WHERE a.user_id = v_me),
    'policies_accepted', (SELECT coalesce(jsonb_agg(jsonb_build_object('step', a.context, 'version', a.policy_version, 'at', a.accepted_at) ORDER BY a.accepted_at), '[]') FROM public.ride_policy_acceptances a WHERE a.user_id = v_me),
    'notice_choices', (SELECT to_jsonb(n) - 'user_id' FROM public.ride_notice_preferences n WHERE n.user_id = v_me));
END $$;

-- What stops a deletion. Nothing that belongs to an open ride, payment, complaint or decision may disappear.
CREATE FUNCTION private.ride_erasure_blocks(p_user UUID) RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role = 'admin') THEN 'staff' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = p_user AND membership_status = 'suspended')
      OR EXISTS (SELECT 1 FROM public.ride_account_actions WHERE user_id = p_user AND action <> 'warning' AND lifted_at IS NULL AND (ends_at IS NULL OR ends_at > now())) THEN 'decision' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.rides r WHERE r.rider_id = p_user AND r.status IN ('PUBLISHED', 'FULL', 'IN_PROGRESS'))
      OR EXISTS (SELECT 1 FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE p_user IN (b.passenger_id, r.rider_id) AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS')) THEN 'ride' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.ride_payments p WHERE p_user IN (p.passenger_id, p.driver_id) AND p.state NOT IN ('payout_done', 'refunded') AND (p.state NOT IN ('creating', 'ready') OR p.created_at > now() - interval '30 days')) THEN 'payment' END,
    -- The request to delete is itself a complaint in the category "Something else" about nobody.
    CASE WHEN EXISTS (SELECT 1 FROM public.ride_safety_reports s WHERE p_user IN (s.reporter_id, s.reported_id) AND s.status IN ('OPEN', 'IN_REVIEW') AND NOT (s.reporter_id = p_user AND s.category = 'other' AND s.booking_id IS NULL AND s.reported_id IS NULL))
      OR EXISTS (SELECT 1 FROM public.ride_fraud_claims c WHERE p_user IN (c.claimant_id, c.reported_id) AND c.status IN ('SUBMITTED', 'APPROVED'))
      OR EXISTS (SELECT 1 FROM public.ride_registration_conflicts c LEFT JOIN public.ride_vehicles v ON v.id = c.vehicle_id WHERE c.status = 'open' AND p_user IN (c.claimant_id, v.owner_id)) THEN 'case' END], NULL) $$;

-- Deletes the personal data of one member on request. p_really = false only tells what would happen.
-- Name, phone, number plate and chat stay for one year after the last ride (accidents, police, the one-year rule of the DPDP Rules 2025); then it is run once more.
-- Bookings, payments, complaints, the audit log and accepted policies stay for good: they are records, and hold an id instead of a name.
CREATE FUNCTION public.erase_ride_member(p_user UUID, p_reason TEXT, p_really BOOLEAN DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v_blocks TEXT[]; v_until DATE; v_files INTEGER;
BEGIN
  PERFORM 1 FROM public.ride_members WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  v_blocks := private.ride_erasure_blocks(p_user);
  SELECT (max(r.departure_at) + interval '1 year')::date INTO v_until FROM public.rides r LEFT JOIN public.ride_bookings b ON b.ride_id = r.id AND b.status = 'COMPLETED'
    WHERE (b.passenger_id = p_user OR (r.rider_id = p_user AND b.id IS NOT NULL)) AND r.departure_at > now() - interval '1 year';
  SELECT count(*) INTO v_files FROM public.ride_documents WHERE owner_id = p_user AND file_deleted_at IS NULL;
  IF p_really IS NOT TRUE OR v_blocks <> '{}' THEN RETURN jsonb_build_object('done', false, 'blocks', to_jsonb(v_blocks), 'files', v_files, 'name_kept_until', v_until); END IF;
  PERFORM private.need_identity();
  IF length(trim(coalesce(p_reason, ''))) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write why, for example the number of the request' USING ERRCODE = 'P0001'; END IF;

  UPDATE public.ride_members SET membership_status = 'deactivated', updated_at = now() WHERE user_id = p_user AND membership_status <> 'deactivated';
  INSERT INTO private.ride_files_to_erase (path) SELECT file_path FROM public.ride_documents WHERE owner_id = p_user AND file_deleted_at IS NULL ON CONFLICT DO NOTHING;
  UPDATE public.ride_documents SET doc_number = NULL, doc_number_hint = NULL, doc_number_hash = NULL, content_hash = NULL, file_name = 'deleted' WHERE owner_id = p_user;
  DELETE FROM public.ride_emergency_contacts WHERE user_id = p_user;
  DELETE FROM public.ride_saved_places WHERE user_id = p_user;
  DELETE FROM public.ride_saved_routes WHERE user_id = p_user;
  DELETE FROM public.ride_payout_accounts WHERE user_id = p_user;
  DELETE FROM public.ride_push_devices WHERE user_id = p_user;
  DELETE FROM public.ride_notice_preferences WHERE user_id = p_user;
  DELETE FROM public.ride_invite_links WHERE user_id = p_user;
  DELETE FROM public.ride_invite_uses WHERE new_member_id = p_user;
  DELETE FROM private.ride_phone_codes WHERE user_id = p_user;
  DELETE FROM public.ride_trip_shares WHERE owner_id = p_user;
  DELETE FROM public.ride_live_locations l USING public.rides r WHERE r.id = l.ride_id AND r.rider_id = p_user;
  DELETE FROM public.ride_passenger_requests WHERE passenger_id = p_user AND matched_booking_id IS NULL;
  DELETE FROM public.ride_student_profiles WHERE user_id = p_user;
  DELETE FROM public.ride_college_verifications WHERE user_id = p_user;
  DELETE FROM public.ride_notifications WHERE user_id = p_user;
  UPDATE public.ride_vehicles SET is_active = false, photo_code = NULL, updated_at = now() WHERE owner_id = p_user;
  UPDATE public.ride_members SET display_name = 'Former member', profile_photo_path = NULL, city = NULL, member_category = NULL, updated_at = now() WHERE user_id = p_user;
  IF v_until IS NULL THEN
    UPDATE public.ride_members SET legal_name = NULL, date_of_birth = NULL, verified_phone = NULL, state = NULL WHERE user_id = p_user;
    UPDATE public.ride_vehicles SET registration_number = 'DELETED' WHERE owner_id = p_user;
  END IF;
  PERFORM private.ride_audit(p_user, 'ERASE_MEMBER_DATA', 'ride_members', p_user, CASE WHEN v_until IS NULL THEN 'all' ELSE 'partly' END, NULL, NULL, p_reason);
  RETURN jsonb_build_object('done', true, 'blocks', '[]'::jsonb, 'files', v_files, 'name_kept_until', v_until);
END $$;

REVOKE ALL ON FUNCTION private.browser_name(TEXT), private.quota_step(NUMERIC, NUMERIC), private.ride_security_facts(), private.ride_health_problems(JSONB), private.ride_erasure_blocks(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.count_security_event(TEXT), public.record_ride_backup(DATE, TEXT, BOOLEAN), public.export_my_ride_data(), public.erase_ride_member(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_security_event(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_ride_backup(DATE, TEXT, BOOLEAN), public.export_my_ride_data(), public.erase_ride_member(UUID, TEXT, BOOLEAN) TO authenticated;
