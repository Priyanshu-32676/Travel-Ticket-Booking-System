-- System Health for reviewers: what the server really knows about itself, what is wrong, and a notice to the Super Admins when something is.
-- Nothing here changes a booking, a payment or a setting. No secret, no name of a member and no text of a request is ever returned.

CREATE TABLE private.ride_function_probes (name TEXT PRIMARY KEY, request_id BIGINT, asked_at TIMESTAMPTZ NOT NULL DEFAULT now(), status INTEGER, answered_at TIMESTAMPTZ, note TEXT);
ALTER TABLE private.ride_function_probes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ride_function_probes FROM PUBLIC, anon, authenticated;

INSERT INTO private.ride_notice_kinds (event_type, topic, essential, email, push) VALUES ('SYSTEM_ALERT', 'account', true, true, true) ON CONFLICT (event_type) DO NOTHING;

-- Asks every function for a plain page. A function that is there refuses (401, 403, 405); one that is missing or broken says 404 or 5xx. No work is started by this.
CREATE FUNCTION private.probe_ride_functions() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF to_regnamespace('net') IS NULL OR to_regnamespace('vault') IS NULL THEN RETURN; END IF;
  EXECUTE $q$ INSERT INTO private.ride_function_probes (name, request_id, asked_at)
    SELECT n, net.http_get(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/' || n, timeout_milliseconds := 15000), now()
    FROM unnest(ARRAY['ridemate_geo', 'ridemate_payment', 'sync_ridemate_payments', 'ridemate_payment_webhook', 'ridemate_phone_code', 'upload_ridemate_document', 'get_ridemate_doc_signed_url', 'ridemate_evidence', 'clean_ridemate_docs', 'send_ridemate_notices', 'process_email_outbox']) n
    ON CONFLICT (name) DO UPDATE SET request_id = EXCLUDED.request_id, asked_at = EXCLUDED.asked_at $q$;
END $$;
-- The answers stay in pg_net for some hours only, so they are kept here.
CREATE FUNCTION private.read_ride_probes() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF to_regclass('net._http_response') IS NULL THEN RETURN; END IF;
  EXECUTE $q$ UPDATE private.ride_function_probes p SET status = r.status_code, answered_at = r.created, note = CASE WHEN r.status_code IS NULL THEN 'no answer' END, request_id = NULL FROM net._http_response r WHERE r.id = p.request_id $q$;
END $$;

-- The longest pause between two runs that is still normal, with some room.
CREATE FUNCTION private.ride_job_pause(p_schedule TEXT) RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_schedule ~ '^\* \* ' THEN interval '10 minutes' WHEN p_schedule ~ '^\*/\d+ \* ' THEN 3 * make_interval(mins => substring(p_schedule FROM '^\*/(\d+)')::int)
    WHEN p_schedule ~ '^[\d,]+ \* ' THEN interval '130 minutes' WHEN p_schedule ~ '^\d+ [\d,]+ \* \* \*$' THEN interval '26 hours' ELSE interval '32 days' END
$$;
CREATE FUNCTION private.ride_job_state() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB := '[]';
BEGIN
  IF to_regclass('cron.job') IS NULL THEN RETURN v; END IF;
  EXECUTE $q$ SELECT coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'last_at', l.start_time, 'last_status', l.status, 'runs', c.n, 'failed', c.bad, 'active', j.active,
      'late', j.active AND l.start_time < now() - private.ride_job_pause(j.schedule),
      'message', CASE WHEN c.bad > 0 THEN (SELECT left(split_part(to_jsonb(d)->>'return_message', E'\n', 1), 160) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.status = 'failed' ORDER BY d.runid DESC LIMIT 1) END) ORDER BY j.jobname), '[]')
    FROM cron.job j LEFT JOIN LATERAL (SELECT start_time, status FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.runid DESC LIMIT 1) l ON true
    CROSS JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE d.status = 'failed') AS bad FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.start_time > now() - interval '1 day') c
    WHERE j.jobname ~ '^ridemate-|^process-email-outbox' $q$ INTO v;
  RETURN v;
END $$;

-- Everything that is measured, in one place. The page and the alerts use the same numbers.
CREATE FUNCTION private.ride_health_facts() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_net JSONB; v_store JSONB; v_live INTEGER; v_probes JSONB;
BEGIN
  IF to_regclass('net._http_response') IS NOT NULL THEN
    EXECUTE $q$ SELECT jsonb_build_object('since', min(created), 'ok', count(*) FILTER (WHERE status_code < 400), 'refused', count(*) FILTER (WHERE status_code BETWEEN 400 AND 499), 'failed', count(*) FILTER (WHERE status_code >= 500),
      'silent', count(*) FILTER (WHERE status_code IS NULL), 'last_bad', max(created) FILTER (WHERE status_code >= 500 OR status_code IS NULL)) FROM net._http_response $q$ INTO v_net;
    EXECUTE $q$ SELECT coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'asked_at', p.asked_at, 'waiting', p.request_id IS NOT NULL AND r.id IS NULL, 'status', CASE WHEN r.id IS NULL THEN p.status ELSE r.status_code END,
      'silent', CASE WHEN r.id IS NULL THEN p.note IS NOT NULL ELSE r.status_code IS NULL END) ORDER BY p.name), '[]') FROM private.ride_function_probes p LEFT JOIN net._http_response r ON r.id = p.request_id $q$ INTO v_probes;
  END IF;
  IF to_regclass('storage.objects') IS NOT NULL THEN
    BEGIN EXECUTE $q$ SELECT jsonb_build_object('files', count(*), 'bytes', coalesce(sum((metadata->>'size')::bigint), 0)) FROM storage.objects $q$ INTO v_store; EXCEPTION WHEN OTHERS THEN v_store := NULL; END;
  END IF;
  IF to_regclass('realtime.subscription') IS NOT NULL THEN
    BEGIN EXECUTE $q$ SELECT count(DISTINCT claims->>'session_id') FROM realtime.subscription $q$ INTO v_live; EXCEPTION WHEN OTHERS THEN v_live := NULL; END;
  END IF;
  RETURN jsonb_build_object('at', now(), 'jobs', private.ride_job_state(), 'calls', v_net, 'functions', coalesce(v_probes, '[]'), 'storage', v_store, 'live_members', v_live,
    'database', jsonb_build_object('bytes', pg_catalog.pg_database_size(pg_catalog.current_database()), 'connections', (SELECT count(*) FROM pg_catalog.pg_stat_activity), 'connections_max', pg_catalog.current_setting('max_connections')::int,
      'up_since', pg_catalog.pg_postmaster_start_time(), 'version', pg_catalog.current_setting('server_version'), 'slowest_seconds', (SELECT coalesce(round(extract(epoch FROM max(now() - query_start))), 0) FROM pg_catalog.pg_stat_activity WHERE state = 'active' AND backend_type = 'client backend' AND pid <> pg_catalog.pg_backend_pid())),
    'geo', (SELECT jsonb_build_object('credits', coalesce(sum(credits), 0), 'limit', 2700, 'errors', coalesce(sum(errors), 0), 'calls', coalesce(sum(provider_calls), 0), 'refused', coalesce(sum(quota_refused), 0), 'paused', EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now()))
      FROM private.geo_usage WHERE day = (now() AT TIME ZONE 'UTC')::date),
    -- Both kinds of e-mail leave through the same Brevo account.
    'email', jsonb_build_object('limit', 300, 'tickets_sent', (SELECT count(*) FROM public.email_outbox WHERE sent_at > now() - interval '1 day'), 'rides_sent', (SELECT count(*) FROM public.ride_deliveries WHERE channel = 'email' AND sent_at > now() - interval '1 day'),
      'waiting', (SELECT count(*) FROM public.email_outbox WHERE status IN ('pending', 'processing')) + (SELECT count(*) FROM public.ride_deliveries WHERE channel = 'email' AND status IN ('pending', 'processing')),
      'oldest_waiting', least((SELECT min(created_at) FROM public.email_outbox WHERE status IN ('pending', 'processing')), (SELECT min(created_at) FROM public.ride_deliveries WHERE channel = 'email' AND status IN ('pending', 'processing'))),
      'tickets_failed', (SELECT count(*) FROM public.email_outbox WHERE status = 'failed' AND created_at > now() - interval '7 days'), 'skipped', (SELECT count(*) FROM public.ride_deliveries WHERE channel = 'email' AND error = 'DAILY_LIMIT' AND created_at > now() - interval '1 day')),
    'notices', jsonb_build_object('devices', (SELECT count(*) FROM public.ride_push_devices), 'push_sent', (SELECT count(*) FROM public.ride_deliveries WHERE channel = 'push' AND sent_at > now() - interval '1 day'),
      'failures', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.n DESC), '[]') FROM (SELECT channel, coalesce(error, 'UNKNOWN') AS error, count(*) AS n, max(created_at) AS last_at FROM public.ride_deliveries WHERE status = 'failed' AND created_at > now() - interval '7 days' GROUP BY 1, 2) x)),
    'payments', (SELECT jsonb_build_object('enabled', f.payments_enabled, 'mode', f.payment_mode) FROM public.ride_feature_flags f WHERE f.id = 1) || (SELECT jsonb_build_object(
        'open', count(*) FILTER (WHERE state IN ('creating', 'ready')), 'oldest_open', min(created_at) FILTER (WHERE state IN ('creating', 'ready')),
        'payout_due', count(*) FILTER (WHERE state = 'payout_due'), 'payout_due_paise', coalesce(sum(amount_paise - fee_paise) FILTER (WHERE state = 'payout_due'), 0), 'oldest_payout', min(updated_at) FILTER (WHERE state = 'payout_due'),
        'refund_due', count(*) FILTER (WHERE state = 'refund_due'), 'oldest_refund', min(updated_at) FILTER (WHERE state = 'refund_due'), 'on_hold', count(*) FILTER (WHERE state = 'on_hold')) FROM public.ride_payments));
END $$;

-- What is wrong, worst first. The website holds the text that says what to do for every key.
CREATE FUNCTION private.ride_health_problems(f JSONB) RETURNS TABLE (key TEXT, level TEXT, detail TEXT) LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT 'function_down', 'red', x->>'name' FROM jsonb_array_elements(f->'functions') x WHERE (x->>'silent')::boolean OR (x->>'status')::int = 404 OR (x->>'status')::int >= 500
  UNION ALL SELECT 'job_failed', 'red', x->>'name' FROM jsonb_array_elements(f->'jobs') x WHERE (x->>'active')::boolean AND x->>'last_status' = 'failed'
  UNION ALL SELECT 'job_late', 'red', x->>'name' FROM jsonb_array_elements(f->'jobs') x WHERE (x->>'late')::boolean
  UNION ALL SELECT 'job_off', 'amber', x->>'name' FROM jsonb_array_elements(f->'jobs') x WHERE NOT (x->>'active')::boolean
  UNION ALL SELECT 'calls_failing', 'red', (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int || ' of ' || ((f#>>'{calls,ok}')::int + (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int) WHERE (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int > greatest(5, 0.1 * ((f#>>'{calls,ok}')::int + (f#>>'{calls,failed}')::int + (f#>>'{calls,silent}')::int))
  UNION ALL SELECT 'refund_waiting', 'red', f#>>'{payments,refund_due}' WHERE (f#>>'{payments,oldest_refund}')::timestamptz < now() - interval '3 days'
  UNION ALL SELECT 'email_waiting', 'red', f#>>'{email,waiting}' WHERE (f#>>'{email,oldest_waiting}')::timestamptz < now() - interval '1 hour'
  UNION ALL SELECT 'connections', CASE WHEN r >= 0.9 THEN 'red' ELSE 'amber' END, (f#>>'{database,connections}') || ' of ' || (f#>>'{database,connections_max}') FROM (SELECT (f#>>'{database,connections}')::numeric / (f#>>'{database,connections_max}')::numeric AS r) q WHERE r >= 0.75
  UNION ALL SELECT 'geo_paused', 'red', NULL WHERE (f#>>'{geo,paused}')::boolean
  UNION ALL SELECT 'geo_quota', CASE WHEN r >= 1 THEN 'red' ELSE 'amber' END, (f#>>'{geo,credits}') || ' of ' || (f#>>'{geo,limit}') FROM (SELECT (f#>>'{geo,credits}')::numeric / (f#>>'{geo,limit}')::numeric AS r) q WHERE r >= 0.8
  UNION ALL SELECT 'email_quota', CASE WHEN n >= 300 THEN 'red' ELSE 'amber' END, n || ' of 300' FROM (SELECT (f#>>'{email,tickets_sent}')::int + (f#>>'{email,rides_sent}')::int AS n) q WHERE n >= 240
  UNION ALL SELECT 'email_failed', 'amber', n::text FROM (SELECT (f#>>'{email,tickets_failed}')::int + coalesce((SELECT sum((x->>'n')::int) FROM jsonb_array_elements(f#>'{notices,failures}') x WHERE x->>'channel' = 'email'), 0) AS n) q WHERE n > 0
  UNION ALL SELECT 'payout_waiting', 'amber', f#>>'{payments,payout_due}' WHERE (f#>>'{payments,oldest_payout}')::timestamptz < now() - interval '2 days'
  UNION ALL SELECT 'payment_hold', 'amber', f#>>'{payments,on_hold}' WHERE (f#>>'{payments,on_hold}')::int > 0
  UNION ALL SELECT 'database_size', CASE WHEN b >= 475 THEN 'red' ELSE 'amber' END, b || ' MB of 500 MB' FROM (SELECT round((f#>>'{database,bytes}')::numeric / 1048576) AS b) q WHERE b >= 400
  UNION ALL SELECT 'storage_size', 'amber', b || ' MB of 1,000 MB' FROM (SELECT round((f#>>'{storage,bytes}')::numeric / 1048576) AS b) q WHERE b >= 800
$$;

CREATE FUNCTION public.get_ride_health() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE f JSONB;
BEGIN
  PERFORM private.require_ride_admin();
  f := private.ride_health_facts();
  RETURN f || jsonb_build_object('super', private.is_ride_super_admin(), 'problems', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.level DESC, p.key), '[]') FROM private.ride_health_problems(f) p),
    'alerts', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]') FROM (SELECT DISTINCT ON (dedupe_key) title, body, created_at FROM public.ride_notifications WHERE event_type = 'SYSTEM_ALERT' AND created_at > now() - interval '14 days' ORDER BY dedupe_key, created_at DESC LIMIT 10) x));
END $$;

-- "Check the functions now". Once a minute at most, whoever asks.
CREATE FUNCTION public.check_ride_functions() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ride_function_probes'));
  PERFORM private.read_ride_probes();
  IF EXISTS (SELECT 1 FROM private.ride_function_probes WHERE asked_at > now() - interval '1 minute') THEN RETURN jsonb_build_object('asked', false); END IF;
  PERFORM private.probe_ride_functions();
  RETURN jsonb_build_object('asked', true);
END $$;

-- Twice an hour: tells the Super Admins about red problems. Each problem once a day, so nobody learns to ignore it.
CREATE FUNCTION private.watch_ride_health() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v INTEGER;
BEGIN
  PERFORM private.read_ride_probes();
  WITH bad AS (SELECT p.key, string_agg(p.detail, ', ' ORDER BY p.detail) AS detail FROM private.ride_health_problems(private.ride_health_facts()) p WHERE p.level = 'red' GROUP BY 1),
    told AS (SELECT private.ride_notify(r.user_id, 'SYSTEM_ALERT', 'RideMate needs your attention', CASE b.key
        WHEN 'function_down' THEN 'A server function does not answer: ' WHEN 'job_failed' THEN 'A scheduled job failed: ' WHEN 'job_late' THEN 'A scheduled job has stopped running: ' WHEN 'calls_failing' THEN 'Many calls to the server functions fail: '
        WHEN 'refund_waiting' THEN 'Refunds are waiting for more than 3 days: ' WHEN 'email_waiting' THEN 'E-mails are waiting for more than an hour: ' WHEN 'connections' THEN 'The database has almost no free connections: ' WHEN 'geo_paused' THEN 'The map service is paused'
        WHEN 'geo_quota' THEN 'The daily limit of the map service is reached: ' WHEN 'email_quota' THEN 'The daily limit of e-mails is reached: ' WHEN 'database_size' THEN 'The database is almost full: ' ELSE 'A problem was found: ' END || coalesce(left(b.detail, 200), '')
        || '. Open System health to see what to do.', '/admin/ridemate?section=health', 'health:' || b.key || ':' || private.ist_today()) AS ok
      FROM bad b CROSS JOIN public.ride_reviewers r WHERE r.is_super_admin)
  SELECT count(*) FILTER (WHERE ok) INTO v FROM told;
  PERFORM private.probe_ride_functions();
  RETURN v;
END $$;

REVOKE ALL ON FUNCTION private.probe_ride_functions(), private.read_ride_probes(), private.ride_job_pause(TEXT), private.ride_job_state(), private.ride_health_facts(), private.ride_health_problems(JSONB), private.watch_ride_health() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_ride_health(), public.check_ride_functions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ride_health(), public.check_ride_functions() TO authenticated;

-- The rules for direct reading ask once per question who is asking, not once per row.
DO $$
DECLARE p RECORD; v_using TEXT; v_check TEXT;
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public' AND tablename ~ '^rides?(_|$)' AND (qual ~ 'auth\.uid\(\)' OR with_check ~ 'auth\.uid\(\)') LOOP
    v_using := regexp_replace(replace(p.qual, '( SELECT auth.uid() AS uid)', 'auth.uid()'), 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    v_check := regexp_replace(replace(p.with_check, '( SELECT auth.uid() AS uid)', 'auth.uid()'), 'auth\.uid\(\)', '(SELECT auth.uid())', 'g');
    EXECUTE format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename) || coalesce(' USING (' || v_using || ')', '') || coalesce(' WITH CHECK (' || v_check || ')', '');
  END LOOP;
END $$;

DO $$
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('ridemate-health-twice-an-hour', '11,41 * * * *', 'SELECT private.watch_ride_health()');
  END IF;
END $$;
