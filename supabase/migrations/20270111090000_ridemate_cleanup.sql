-- RideMate clean-up: what is deleted, when, and proof of it.
-- Every night one function removes records that nobody needs any more. It starts in dry-run mode: it counts and deletes nothing.
-- An administrator switches real deleting on. Bookings, payments, reports, reviews and all audit tables are never deleted here.

ALTER TABLE public.ride_feature_flags ADD COLUMN cleanup_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE public.ride_cleanup_runs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  dry_run BOOLEAN NOT NULL,
  counts JSONB NOT NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.ride_cleanup_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_cleanup_runs FROM PUBLIC, anon, authenticated;
ALTER TABLE public.ride_status_history ALTER COLUMN changed_by DROP NOT NULL; -- empty: closed by the system

-- 1. Rides, bookings and chat (every 15 minutes, as before) -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.expire_outdated_rides()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rides INTEGER := 0; v_reqs INTEGER := 0; v_books INTEGER := 0; v_locs INTEGER := 0; v_msgs INTEGER := 0; v_closed INTEGER := 0; v_r RECORD; v_b RECORD;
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
  -- Nobody ended the ride: close it 12 hours after it should have arrived, say so, and let both people question it.
  FOR v_r IN SELECT r.id, r.rider_id FROM public.rides r WHERE r.status = 'IN_PROGRESS'
      AND greatest(r.departure_at, r.estimated_arrival_at, (SELECT max(b.started_at) FROM public.ride_bookings b WHERE b.ride_id = r.id)) < now() - interval '12 hours' ORDER BY r.id FOR UPDATE SKIP LOCKED LOOP
    FOR v_b IN SELECT id, status, passenger_id, booking_reference FROM public.ride_bookings WHERE ride_id = v_r.id AND status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') ORDER BY (status = 'IN_PROGRESS'), id LOOP
      IF v_b.status = 'IN_PROGRESS' THEN
        PERFORM private.set_ride_booking_status(v_b.id, 'COMPLETED', 'Closed automatically, because nobody ended the ride');
        PERFORM private.ride_notify(x, 'BOOKING_AUTO_CLOSED', 'We closed your ride', 'Nobody ended booking ' || v_b.booking_reference || ', so we closed it as completed. Is that wrong? You can question it for 14 days.', '/customer/ridemate/bookings/' || v_b.id, 'autoclose:' || v_b.id)
          FROM unnest(ARRAY[v_b.passenger_id, v_r.rider_id]) x;
      ELSE
        PERFORM private.set_ride_booking_status(v_b.id, 'EXPIRED', 'The ride left without this booking');
      END IF;
      v_closed := v_closed + 1;
    END LOOP;
    UPDATE public.rides SET status = 'COMPLETED', updated_at = now() WHERE id = v_r.id AND status = 'IN_PROGRESS';
  END LOOP;
  UPDATE public.ride_passenger_requests SET status = 'EXPIRED', updated_at = now() WHERE status = 'OPEN' AND expires_at < now();
  GET DIAGNOSTICS v_reqs = ROW_COUNT;
  DELETE FROM public.ride_live_locations WHERE updated_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_locs = ROW_COUNT;
  -- Keep chat for 90 days after the ride, longer while a report, a dispute or a payment is open.
  DELETE FROM public.ride_messages m USING public.ride_bookings b, public.rides r
  WHERE b.id = m.booking_id AND r.id = b.ride_id AND r.departure_at < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.ride_safety_reports s WHERE s.booking_id = b.id AND s.status IN ('OPEN', 'IN_REVIEW'))
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id AND p.state NOT IN ('creating', 'ready', 'payout_done', 'refunded'));
  GET DIAGNOSTICS v_msgs = ROW_COUNT;
  RETURN jsonb_build_object('expired_rides', v_rides, 'expired_requests', v_reqs, 'expired_bookings', v_books, 'removed_locations', v_locs, 'removed_messages', v_msgs, 'closed_bookings', v_closed);
END;
$function$;

-- 2. Files of documents that were replaced, refused or have ended ----------------------------------------------------------
-- The row stays: number, decision, reviewer and file fingerprint. Only the picture goes, 90 days after the last step.
-- Kept: files of suspended members, of people with an open report, and where a number plate is claimed twice.

CREATE FUNCTION private.ride_files_due()
RETURNS TABLE (path TEXT, document_id UUID) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT d.file_path, d.id FROM public.ride_documents d
  WHERE d.file_deleted_at IS NULL AND d.status IN ('replaced', 'rejected', 'resubmission_required', 'expired')
    AND greatest(d.created_at, d.reviewed_at, CASE WHEN d.status = 'expired' THEN d.expires_at::timestamptz END) < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.ride_documents n WHERE n.owner_id = d.owner_id AND n.doc_category = d.doc_category AND n.vehicle_id IS NOT DISTINCT FROM d.vehicle_id AND n.created_at > now() - interval '90 days')
    AND NOT EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = d.owner_id AND m.membership_status = 'suspended')
    AND NOT EXISTS (SELECT 1 FROM public.ride_safety_reports s WHERE d.owner_id IN (s.reporter_id, s.reported_id) AND s.status IN ('OPEN', 'IN_REVIEW'))
    AND NOT EXISTS (SELECT 1 FROM public.ride_registration_conflicts c WHERE c.status = 'open' AND (c.claimant_id = d.owner_id OR c.vehicle_id = d.vehicle_id))
  UNION ALL
  -- Files without a record: an upload that stopped half-way.
  SELECT o.name, NULL FROM storage.objects o WHERE o.bucket_id = 'ridemate-docs' AND o.created_at < now() - interval '1 day'
    AND NOT EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.file_path = o.name AND d.file_deleted_at IS NULL)
$$;

-- A decision needs the picture. Without it a new copy is necessary.
CREATE FUNCTION private.guard_deleted_ride_file()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'FILE_DELETED: The picture was deleted because it is no longer needed. Ask the member for a new copy' USING ERRCODE = 'P0001';
END $$;
CREATE TRIGGER ride_document_file_gone BEFORE UPDATE OF status ON public.ride_documents FOR EACH ROW
  WHEN (NEW.file_deleted_at IS NOT NULL AND NEW.status IN ('pending', 'under_review', 'approved') AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION private.guard_deleted_ride_file();

-- For the clean_ridemate_docs function only. Files leave the storage through its API, never through SQL.
CREATE FUNCTION public.claim_ride_files()
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(x.path), '{}') FROM (SELECT f.path FROM private.ride_files_due() f
    WHERE EXISTS (SELECT 1 FROM public.ride_feature_flags g WHERE g.id = 1 AND g.cleanup_enabled) LIMIT 100) x
$$;
CREATE FUNCTION public.mark_ride_files_deleted(p_paths TEXT[])
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_d RECORD;
BEGIN
  FOR v_d IN UPDATE public.ride_documents SET file_deleted_at = now() WHERE file_path = ANY (p_paths) AND file_deleted_at IS NULL RETURNING id, owner_id, doc_category, status LOOP
    PERFORM private.ride_audit(v_d.owner_id, 'FILE_DELETED', 'ride_documents', v_d.id, v_d.doc_category, v_d.status, v_d.status, 'No longer needed');
  END LOOP;
  INSERT INTO public.ride_cleanup_runs (dry_run, counts) VALUES (false, jsonb_build_object('files', cardinality(p_paths)));
  RETURN cardinality(p_paths);
END $$;

-- 3. Everything else, once a night --------------------------------------------------------------------------------------------

CREATE FUNCTION private.ride_cleanup_steps()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB := '{}'; n INTEGER;
BEGIN
  DELETE FROM public.rides r WHERE r.status = 'DRAFT' AND r.departure_at < now() - interval '30 days' AND NOT EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id);
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('drafts', n);
  DELETE FROM public.ride_request_invites i USING public.rides r WHERE r.id = i.ride_id AND i.booking_id IS NULL AND r.departure_at < now() - interval '90 days';
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('offers', n);
  DELETE FROM public.ride_passenger_requests q WHERE q.status IN ('EXPIRED', 'CANCELLED', 'COMPLETED') AND greatest(q.updated_at, q.desired_departure_at) < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM public.ride_safety_reports s WHERE s.status IN ('OPEN', 'IN_REVIEW') AND (s.booking_id = q.matched_booking_id OR q.passenger_id IN (s.reporter_id, s.reported_id)));
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('requests', n);
  DELETE FROM public.ride_trip_shares WHERE expires_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('trip_links', n);
  DELETE FROM public.ride_start_codes WHERE expires_at < now() - interval '1 day';
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('start_codes', n);
  DELETE FROM public.ride_notifications WHERE created_at < now() - interval '180 days';
  GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('notifications', n);
  DELETE FROM public.ride_cleanup_runs WHERE ran_at < now() - interval '1 year';
  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE 'DELETE FROM cron.job_run_details WHERE end_time < now() - interval ''14 days''';
    GET DIAGNOSTICS n = ROW_COUNT; v := v || jsonb_build_object('job_logs', n);
  END IF;
  RETURN v;
END $$;

-- Dry run: do the same work, keep the numbers, and undo it. So the preview can never differ from the real run.
CREATE FUNCTION private.run_ride_cleanup(p_dry_run BOOLEAN DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB; v_dry BOOLEAN := coalesce(p_dry_run, (SELECT NOT cleanup_enabled FROM public.ride_feature_flags WHERE id = 1), true); v_files INTEGER;
BEGIN
  BEGIN
    v := private.ride_cleanup_steps();
    IF v_dry THEN RAISE EXCEPTION USING ERRCODE = 'DRYRN'; END IF;
  EXCEPTION WHEN SQLSTATE 'DRYRN' THEN NULL;
  END;
  IF v_dry THEN SELECT count(*) INTO v_files FROM private.ride_files_due(); v := v || jsonb_build_object('files', v_files); END IF;
  INSERT INTO public.ride_cleanup_runs (dry_run, counts, actor_id) VALUES (v_dry, v, auth.uid());
  RETURN jsonb_build_object('dry_run', v_dry, 'counts', v);
END $$;

-- 4. For administrators -----------------------------------------------------------------------------------------------------------

CREATE FUNCTION public.preview_ride_cleanup()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN private.run_ride_cleanup(true);
END $$;

CREATE FUNCTION public.get_ride_cleanup()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_jobs JSONB := '[]';
BEGIN
  PERFORM private.require_ride_admin();
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE $q$ SELECT coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'last_at', l.start_time, 'last_status', l.status, 'failed', f.n) ORDER BY j.jobname), '[]')
      FROM cron.job j LEFT JOIN LATERAL (SELECT start_time, status FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.runid DESC LIMIT 1) l ON true
      CROSS JOIN LATERAL (SELECT count(*) AS n FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.status = 'failed' AND d.start_time > now() - interval '7 days') f
      WHERE j.jobname LIKE 'ridemate-%' AND j.active $q$ INTO v_jobs;
  END IF;
  RETURN jsonb_build_object('enabled', (SELECT cleanup_enabled FROM public.ride_feature_flags WHERE id = 1), 'jobs', v_jobs,
    'runs', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id DESC), '[]') FROM (SELECT id, ran_at, dry_run, counts, actor_id IS NOT NULL AS by_hand FROM public.ride_cleanup_runs ORDER BY id DESC LIMIT 10) x));
END $$;

CREATE OR REPLACE FUNCTION public.set_ride_feature_flag(p_flag text, p_enabled boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  IF p_enabled IS NULL OR p_flag NOT IN ('membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled',
    'chat_enabled', 'live_location_enabled', 'payments_enabled', 'college_rides_enabled', 'cleanup_enabled', 'maintenance_mode') THEN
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
$function$;

-- 5. Rights and schedule ------------------------------------------------------------------------------------------------------------

REVOKE ALL ON FUNCTION private.ride_files_due(), private.guard_deleted_ride_file(), private.ride_cleanup_steps(), private.run_ride_cleanup(BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_outdated_rides(), public.claim_ride_files(), public.mark_ride_files_deleted(TEXT[]), public.preview_ride_cleanup(), public.get_ride_cleanup(), public.set_ride_feature_flag(TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
-- No page uses these two any more. The first one named every community, also while communities are switched off.
REVOKE ALL ON FUNCTION public.get_available_ride_colleges(), public.get_ride_admin_rides(p_status text, p_search text, p_offset integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ride_files(), public.mark_ride_files_deleted(TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.preview_ride_cleanup(), public.get_ride_cleanup(), public.set_ride_feature_flag(TEXT, BOOLEAN, TEXT) TO authenticated;

DO $do$
BEGIN
  -- A helper of the platform that turns on row security for new tables. It runs by itself; nobody needs to call it.
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated; END IF;
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('ridemate-clean-up-nightly', '10 21 * * *', 'select private.run_ride_cleanup();'); -- 02:40 in India
    IF to_regnamespace('net') IS NOT NULL AND to_regnamespace('vault') IS NOT NULL THEN
      PERFORM cron.schedule('ridemate-clean-files-nightly', '20 21 * * *', $job$
        SELECT net.http_post(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/clean_ridemate_docs',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_scheduler_secret')), body := '{}'::jsonb)
        FROM public.ride_feature_flags WHERE id = 1 AND cleanup_enabled $job$);
    END IF;
  END IF;
END $do$;
