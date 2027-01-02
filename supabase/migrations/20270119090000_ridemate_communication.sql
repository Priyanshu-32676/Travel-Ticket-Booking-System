-- RideMate communication: e-mail and browser notices from the existing notice list, choices of each member, missing reminders,
-- invitations, unpaid rides, announcements, and codes by SMS (off until a provider is connected).
-- Only adds. Ticket e-mails (email_outbox, process_email_outbox) are not touched.

ALTER TABLE public.ride_feature_flags
  ADD COLUMN notice_email_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN notice_push_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN sms_codes_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN push_public_key TEXT,
  -- After this many unpaid rides a member cannot book another paid seat. 0 switches the rule off, and it starts off.
  ADD COLUMN unpaid_ride_limit INTEGER NOT NULL DEFAULT 0 CHECK (unpaid_ride_limit BETWEEN 0 AND 20),
  ADD COLUMN unpaid_ride_days INTEGER NOT NULL DEFAULT 7 CHECK (unpaid_ride_days BETWEEN 1 AND 60);
UPDATE public.ride_feature_flags SET policy_version = '2026-12-31-draft-4' WHERE id = 1;

-- 1. What may leave the website, and how. Essential notices are about money, a booking that changes, or the account.
CREATE TABLE private.ride_notice_kinds (
  event_type TEXT PRIMARY KEY, topic TEXT NOT NULL CHECK (topic IN ('rides', 'chat', 'account', 'money', 'promotions')),
  essential BOOLEAN NOT NULL, email BOOLEAN NOT NULL, push BOOLEAN NOT NULL);
ALTER TABLE private.ride_notice_kinds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ride_notice_kinds FROM PUBLIC, anon, authenticated;
INSERT INTO private.ride_notice_kinds (event_type, topic, essential, email, push) VALUES
  ('RIDE_REQUEST', 'rides', false, true, true), ('INVITE_ACCEPTED', 'rides', false, true, true), ('REQUEST_INVITE', 'rides', false, false, true), ('REQUEST_NEARBY', 'rides', false, false, true),
  ('BOOKING_CONFIRMED', 'rides', true, true, true), ('BOOKING_REJECTED', 'rides', false, true, true), ('BOOKING_EXPIRED', 'rides', false, true, true),
  ('BOOKING_CANCELLED', 'rides', true, true, true), ('RIDE_CANCELLED', 'rides', true, true, true), ('RIDE_RESCHEDULED', 'rides', true, true, true), ('RIDE_NEEDS_PAPERS', 'rides', true, true, true),
  ('BOOKING_DRIVER_ARRIVING', 'rides', false, false, true), ('BOOKING_DRIVER_ARRIVED', 'rides', false, false, true), ('RIDE_STARTED', 'rides', false, false, true),
  ('BOOKING_COMPLETED', 'rides', false, true, true), ('BOOKING_AUTO_CLOSED', 'rides', true, true, true), ('BOOKING_NO_SHOW', 'rides', true, true, true), ('DRIVER_ABSENT', 'rides', true, true, true),
  ('BOOKING_DISPUTED', 'rides', true, true, true), ('BOOKING_DISPUTE_CLOSED', 'rides', true, true, true),
  ('RIDE_TOMORROW', 'rides', false, true, true), ('RIDE_SOON', 'rides', false, false, true), ('RESPONSE_WAITING', 'rides', false, true, true), ('REQUEST_ENDING', 'rides', false, false, true),
  ('NEW_MESSAGE', 'chat', false, false, true),
  ('PAYMENT_DUE', 'money', true, true, true), ('PAYMENT_FAILED', 'money', true, true, true), ('RIDE_PAID', 'money', true, true, true), ('PAYOUT_SENT', 'money', true, true, true),
  ('REFUND_DUE', 'money', true, true, true), ('RIDE_REFUNDED', 'money', true, true, true), ('FRAUD_CLAIM', 'money', true, true, true),
  ('MEMBERSHIP_SUBMITTED', 'account', true, true, false), ('REVIEW_APPROVED', 'account', true, true, true), ('REVIEW_NEEDS_ACTION', 'account', true, true, true), ('DOCUMENT_EXPIRING', 'account', true, true, true),
  ('COMMUNITY_APPROVED', 'account', true, true, true), ('COMMUNITY_REJECTED', 'account', true, true, true), ('COMMUNITY_REVOKED', 'account', true, true, true),
  ('ACCOUNT_DECISION', 'account', true, true, true), ('REPORT_UPDATE', 'account', true, true, true), ('VERIFICATION_WAITING', 'account', false, true, true), ('UNREAD_REMINDER', 'account', false, true, false),
  ('TO_CHECK', 'account', false, false, true), ('ANNOUNCEMENT', 'account', false, false, true), ('PROMOTION', 'promotions', false, false, true), ('DELIVERY_TEST', 'account', true, true, true);

-- 2. The choices of a member. No row means: everything on, promotions off.
CREATE TABLE public.ride_notice_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  rides BOOLEAN NOT NULL DEFAULT true, chat BOOLEAN NOT NULL DEFAULT true, email BOOLEAN NOT NULL DEFAULT true, push BOOLEAN NOT NULL DEFAULT true,
  promotions BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE public.ride_push_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE CHECK (length(endpoint) <= 1000), p256dh TEXT NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'), auth TEXT NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 60), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_sent_at TIMESTAMPTZ);
CREATE INDEX ride_push_devices_user ON public.ride_push_devices (user_id);

-- 3. One row for each e-mail and each device. This is the delivery history.
CREATE TABLE public.ride_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), notice_id UUID NOT NULL REFERENCES public.ride_notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, event_type TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('email', 'push')),
  device_id UUID REFERENCES public.ride_push_devices(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0, next_try_at TIMESTAMPTZ NOT NULL DEFAULT now(), error TEXT CHECK (length(error) <= 200), provider_message_id TEXT CHECK (length(provider_message_id) <= 300),
  -- What the e-mail provider says later: 'sent' only means that it took the message.
  outcome TEXT CHECK (outcome IN ('delivered', 'bounced', 'blocked')), outcome_checks INTEGER NOT NULL DEFAULT 0, outcome_check_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), sent_at TIMESTAMPTZ);
CREATE UNIQUE INDEX ride_deliveries_once ON public.ride_deliveries (notice_id, channel, coalesce(device_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX ride_deliveries_due ON public.ride_deliveries (next_try_at) WHERE status IN ('pending', 'processing');
CREATE INDEX ride_deliveries_recent ON public.ride_deliveries (created_at DESC);
CREATE INDEX ride_deliveries_device ON public.ride_deliveries (device_id) WHERE device_id IS NOT NULL;

-- 4. The rest: runs of the reminders, announcements, invitations, codes by SMS
CREATE TABLE public.ride_reminder_runs (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ran_at TIMESTAMPTZ NOT NULL DEFAULT now(), counts JSONB NOT NULL, errors JSONB NOT NULL DEFAULT '{}');
CREATE TABLE public.ride_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), kind TEXT NOT NULL CHECK (kind IN ('service', 'promotion')), audience TEXT NOT NULL CHECK (audience IN ('everyone', 'drivers')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 80), body TEXT NOT NULL CHECK (length(body) BETWEEN 5 AND 400), link TEXT CHECK (link ~ '^/[A-Za-z0-9/_?=&#-]*$'),
  recipients INTEGER NOT NULL DEFAULT 0, created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), withdrawn_at TIMESTAMPTZ);
CREATE TABLE public.ride_invite_links (user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, code TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{10}$'), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE public.ride_invite_uses (new_member_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, inviter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX ride_invite_uses_inviter ON public.ride_invite_uses (inviter_id);
CREATE TABLE private.ride_phone_codes (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, phone TEXT NOT NULL, code_hash BYTEA, salt UUID NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, day DATE NOT NULL, sent_today INTEGER NOT NULL DEFAULT 0, last_sent_at TIMESTAMPTZ NOT NULL);
DO $do$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['public.ride_notice_preferences', 'public.ride_push_devices', 'public.ride_deliveries', 'public.ride_reminder_runs', 'public.ride_announcements', 'public.ride_invite_links', 'public.ride_invite_uses', 'private.ride_phone_codes'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $do$;

-- 5. From a notice to its e-mail and its devices
-- Wakes the sender at once. The job that runs every minute sends whatever this misses.
CREATE FUNCTION private.kick_ride_deliveries() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF to_regnamespace('net') IS NULL OR to_regnamespace('vault') IS NULL OR current_setting('ridemate.kicked', true) = '1' THEN RETURN; END IF;
  PERFORM set_config('ridemate.kicked', '1', true);
  EXECUTE $q$ SELECT net.http_post(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/send_ridemate_notices',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_scheduler_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000) $q$;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ride deliveries not started: %', SQLERRM;
END $$;

CREATE FUNCTION private.queue_ride_notice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE k private.ride_notice_kinds%ROWTYPE; p public.ride_notice_preferences%ROWTYPE; f public.ride_feature_flags%ROWTYPE; v_topic BOOLEAN; v_full BOOLEAN := false; v_any BOOLEAN := false;
BEGIN
  SELECT * INTO k FROM private.ride_notice_kinds WHERE event_type = NEW.event_type;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO f FROM public.ride_feature_flags WHERE id = 1;
  SELECT * INTO p FROM public.ride_notice_preferences WHERE user_id = NEW.user_id;
  v_topic := CASE k.topic WHEN 'rides' THEN coalesce(p.rides, true) WHEN 'chat' THEN coalesce(p.chat, true) WHEN 'promotions' THEN coalesce(p.promotions, false) ELSE true END;
  IF k.email AND f.notice_email_enabled AND (k.essential OR (coalesce(p.email, true) AND v_topic)) AND NOT (
      -- No e-mail for every single paper, and only one e-mail when a ride ends with a payment.
      (NEW.event_type = 'REVIEW_APPROVED' AND NEW.title NOT IN ('You are a verified member', 'You are a verified driver', 'Vehicle verified'))
      OR (NEW.event_type = 'BOOKING_COMPLETED' AND EXISTS (SELECT 1 FROM public.ride_notifications o WHERE o.user_id = NEW.user_id AND o.event_type = 'PAYMENT_DUE' AND o.link = NEW.link))
      OR (NEW.event_type = 'RIDE_PAID' AND NEW.title = 'Passenger has paid')) THEN
    -- Ticket e-mails use the same provider and its daily limit. Optional ride e-mails leave them room.
    IF NOT k.essential THEN
      SELECT count(*) >= 150 INTO v_full FROM public.ride_deliveries WHERE channel = 'email' AND status <> 'skipped' AND created_at >= (private.ist_today()::timestamp AT TIME ZONE 'Asia/Kolkata');
    END IF;
    INSERT INTO public.ride_deliveries (notice_id, user_id, event_type, channel, status, error) VALUES (NEW.id, NEW.user_id, NEW.event_type, 'email', CASE WHEN v_full THEN 'skipped' ELSE 'pending' END, CASE WHEN v_full THEN 'DAILY_LIMIT' END);
    v_any := NOT v_full;
  END IF;
  IF k.push AND f.notice_push_enabled AND coalesce(p.push, true) AND (k.essential OR v_topic) THEN
    INSERT INTO public.ride_deliveries (notice_id, user_id, event_type, channel, device_id) SELECT NEW.id, NEW.user_id, NEW.event_type, 'push', d.id FROM public.ride_push_devices d WHERE d.user_id = NEW.user_id;
    v_any := v_any OR FOUND;
  END IF;
  IF v_any THEN PERFORM private.kick_ride_deliveries(); END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'ride notice % not queued: %', NEW.event_type, SQLERRM; -- a booking never fails because of its e-mail
  RETURN NULL;
END $$;
CREATE TRIGGER ride_notice_queue AFTER INSERT ON public.ride_notifications FOR EACH ROW EXECUTE FUNCTION private.queue_ride_notice();

-- What the message needs besides the notice: references, day and amounts. No place, no phone number, no document.
CREATE FUNCTION private.ride_notice_facts(p_link TEXT, p_user UUID) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('booking', b.booking_reference, 'ride', r.ride_reference, 'seats', b.seats, 'driver', r.rider_id = p_user,
    'departure', to_char(r.departure_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI am') || ' IST', 'test', r.payment_mode = 'test' AND b.contribution_paise > 0,
    'share_paise', b.contribution_paise, 'fees_paise', b.platform_fee_paise + b.transaction_fee_paise, 'tax_paise', b.tax_paise,
    'total_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise, 'payment_id', p.gateway_payment_id, 'paid_paise', CASE WHEN p.paid_at IS NOT NULL THEN p.amount_paise END,
    'refunded_paise', p.refunded_paise, 'payout_paise', p.payout_paise)
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  WHERE b.id = substring(p_link FROM '/bookings/([0-9a-f]{8}-[0-9a-f-]{27})')::uuid AND p_user IN (b.passenger_id, r.rider_id);
$$;

-- 6. Only for the Edge Function send_ridemate_notices
CREATE FUNCTION public.claim_ride_deliveries(p_limit INTEGER DEFAULT 20) RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.ride_deliveries d SET status = 'skipped', error = CASE WHEN n.is_read THEN 'ALREADY_READ' ELSE 'TOO_LATE' END FROM public.ride_notifications n
    WHERE n.id = d.notice_id AND d.channel = 'push' AND d.status = 'pending' AND (n.is_read OR n.created_at < now() - interval '6 hours');
  UPDATE public.ride_deliveries SET status = 'skipped', error = 'DEVICE_GONE' WHERE channel = 'push' AND status IN ('pending', 'processing') AND device_id IS NULL;
  UPDATE public.ride_deliveries SET status = 'failed', error = coalesce(error, 'NO_ANSWER') WHERE status = 'processing' AND attempts >= 5 AND next_try_at <= clock_timestamp();
  RETURN QUERY WITH due AS (
      SELECT d.id FROM public.ride_deliveries d WHERE d.status IN ('pending', 'processing') AND d.next_try_at <= clock_timestamp() ORDER BY d.next_try_at LIMIT greatest(1, least(p_limit, 50)) FOR UPDATE SKIP LOCKED),
    mine AS (UPDATE public.ride_deliveries d SET status = 'processing', attempts = d.attempts + 1, next_try_at = clock_timestamp() + interval '5 minutes' FROM due WHERE d.id = due.id RETURNING d.*)
    SELECT jsonb_build_object('id', m.id, 'channel', m.channel, 'attempts', m.attempts, 'user_id', m.user_id, 'event', m.event_type, 'title', n.title, 'body', n.body, 'link', n.link, 'notice_id', n.id,
      'name', (SELECT split_part(trim(x.display_name), ' ', 1) FROM public.ride_members x WHERE x.user_id = m.user_id), 'facts', private.ride_notice_facts(n.link, m.user_id),
      'device', (SELECT jsonb_build_object('endpoint', v.endpoint, 'p256dh', v.p256dh, 'auth', v.auth) FROM public.ride_push_devices v WHERE v.id = m.device_id))
    FROM mine m JOIN public.ride_notifications n ON n.id = m.notice_id;
END $$;

-- p_result: sent, retry, failed, or gone (the browser has ended this subscription)
CREATE FUNCTION public.finish_ride_delivery(p_id UUID, p_result TEXT, p_error TEXT DEFAULT NULL, p_message_id TEXT DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.ride_deliveries%ROWTYPE; v_end BOOLEAN;
BEGIN
  SELECT * INTO d FROM public.ride_deliveries WHERE id = p_id AND status = 'processing' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  v_end := p_result <> 'retry' OR d.attempts >= 5;
  UPDATE public.ride_deliveries SET status = CASE WHEN p_result = 'sent' THEN 'sent' WHEN p_result = 'gone' THEN 'skipped' WHEN v_end THEN 'failed' ELSE 'pending' END,
    error = CASE WHEN p_result = 'sent' THEN NULL WHEN p_result = 'gone' THEN 'DEVICE_GONE' ELSE left(coalesce(p_error, 'UNKNOWN'), 200) END, provider_message_id = left(p_message_id, 300),
    sent_at = CASE WHEN p_result = 'sent' THEN now() END, next_try_at = clock_timestamp() + make_interval(mins => (2 ^ d.attempts)::integer),
    outcome_check_at = CASE WHEN p_result = 'sent' AND d.channel = 'email' AND p_message_id IS NOT NULL THEN now() + interval '3 minutes' END WHERE id = p_id;
  IF p_result = 'gone' THEN DELETE FROM public.ride_push_devices WHERE id = d.device_id;
  ELSIF p_result = 'sent' AND d.device_id IS NOT NULL THEN UPDATE public.ride_push_devices SET last_sent_at = now() WHERE id = d.device_id; END IF;
END $$;

-- E-mails whose real result is not known yet: asked after 3 minutes, 1 hour, 1 day, and then no more.
CREATE FUNCTION public.claim_ride_email_checks(p_limit INTEGER DEFAULT 5) RETURNS SETOF jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH due AS (SELECT id FROM public.ride_deliveries WHERE channel = 'email' AND status = 'sent' AND outcome IS NULL AND outcome_check_at <= now() ORDER BY outcome_check_at LIMIT least(p_limit, 10) FOR UPDATE SKIP LOCKED)
  UPDATE public.ride_deliveries d SET outcome_checks = d.outcome_checks + 1, outcome_check_at = CASE d.outcome_checks WHEN 0 THEN now() + interval '1 hour' WHEN 1 THEN now() + interval '1 day' END
  FROM due WHERE d.id = due.id RETURNING jsonb_build_object('id', d.id, 'message_id', d.provider_message_id);
$$;
CREATE FUNCTION public.set_ride_email_outcome(p_id UUID, p_outcome TEXT) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.ride_deliveries SET outcome = p_outcome, outcome_check_at = NULL WHERE id = p_id AND status = 'sent' AND channel = 'email';
$$;

-- The key pair of the website for browser notices. The Edge Function makes it once; the secret half is stored in the vault.
CREATE FUNCTION public.save_ride_push_key(p_public TEXT, p_private TEXT) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND push_public_key IS NOT NULL) OR p_public !~ '^[A-Za-z0-9_-]{87}$' OR p_private !~ '^[A-Za-z0-9_-]{43}$' THEN RETURN false; END IF;
  EXECUTE 'SELECT vault.create_secret($1, ''ridemate_push_private_key'')' USING p_private;
  UPDATE public.ride_feature_flags SET push_public_key = p_public WHERE id = 1;
  RETURN true;
END $$;
CREATE FUNCTION public.get_ride_push_key() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_public TEXT; v_private TEXT;
BEGIN
  SELECT push_public_key INTO v_public FROM public.ride_feature_flags WHERE id = 1;
  IF v_public IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = ''ridemate_push_private_key''' INTO v_private;
  RETURN jsonb_build_object('public', v_public, 'private', v_private);
END $$;

-- 7. For the member: choices and devices
CREATE FUNCTION public.get_my_ride_notice_settings() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('rides', coalesce(p.rides, true), 'chat', coalesce(p.chat, true), 'email', coalesce(p.email, true), 'push', coalesce(p.push, true), 'promotions', coalesce(p.promotions, false),
    'email_on', f.notice_email_enabled, 'sms_on', f.sms_codes_enabled, 'push_key', CASE WHEN f.notice_push_enabled THEN f.push_public_key END,
    'devices', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label, 'endpoint', d.endpoint, 'created_at', d.created_at) ORDER BY d.created_at), '[]') FROM public.ride_push_devices d WHERE d.user_id = auth.uid()))
  FROM public.ride_feature_flags f LEFT JOIN public.ride_notice_preferences p ON p.user_id = auth.uid() WHERE f.id = 1 AND auth.uid() IS NOT NULL;
$$;
CREATE FUNCTION public.set_my_ride_notice_setting(p_name TEXT, p_on BOOLEAN) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Please sign in' USING ERRCODE = 'P0001'; END IF;
  IF p_on IS NULL OR p_name IS NULL OR p_name NOT IN ('rides', 'chat', 'email', 'push', 'promotions') THEN RAISE EXCEPTION 'VALIDATION_ERROR: Unknown setting' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_notice_preferences (user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  EXECUTE format('UPDATE public.ride_notice_preferences SET %I = $1, updated_at = now() WHERE user_id = $2', p_name) USING p_on, auth.uid();
  RETURN public.get_my_ride_notice_settings();
END $$;
CREATE FUNCTION public.save_ride_push_device(p_endpoint TEXT, p_p256dh TEXT, p_auth TEXT, p_label TEXT) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = auth.uid() AND membership_status <> 'deactivated') THEN RAISE EXCEPTION 'FORBIDDEN: Join RideMate first' USING ERRCODE = 'P0001'; END IF;
  -- Only the push services of the browsers. Our server never calls another address.
  IF p_endpoint IS NULL OR p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[!-~]+$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: This browser is not supported yet' USING ERRCODE = 'P0001';
  END IF;
  DELETE FROM public.ride_push_devices WHERE id IN (SELECT id FROM public.ride_push_devices WHERE user_id = auth.uid() AND endpoint <> p_endpoint ORDER BY created_at DESC OFFSET 9);
  -- A shared computer belongs to the member who switched it on last.
  INSERT INTO public.ride_push_devices (user_id, endpoint, p256dh, auth, label) VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(nullif(trim(p_label), ''), 'Browser'), 60))
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, label = EXCLUDED.label, created_at = now(), last_sent_at = NULL;
  INSERT INTO public.ride_notice_preferences (user_id, push) VALUES (auth.uid(), true) ON CONFLICT (user_id) DO UPDATE SET push = true, updated_at = now();
  RETURN public.get_my_ride_notice_settings();
END $$;
CREATE FUNCTION public.delete_ride_push_device(p_endpoint TEXT) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.ride_push_devices WHERE user_id = auth.uid() AND endpoint = p_endpoint;
$$;

-- 8. Missing notices
-- A request that nobody answered, or a ride that never started, ended without a word until now.
CREATE FUNCTION private.notify_ride_expired() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_asked BOOLEAN := OLD.status = 'REQUESTED'; v_link TEXT := '/customer/ridemate/bookings/' || NEW.id;
BEGIN
  PERFORM private.ride_notify(NEW.passenger_id, 'BOOKING_EXPIRED', CASE WHEN v_asked THEN 'No answer from the driver' ELSE 'The ride did not start' END,
    'Booking ' || NEW.booking_reference || CASE WHEN v_asked THEN ' ended without an answer. You pay nothing. Look for another ride.' ELSE ' was closed because the ride was not started here. You pay nothing. Did something go wrong? Report it on the booking page.' END, v_link, 'expired:' || NEW.id);
  IF NOT v_asked THEN
    PERFORM private.ride_notify(r.rider_id, 'BOOKING_EXPIRED', 'The ride did not start', 'Booking ' || NEW.booking_reference || ' was closed because the ride was not started here.', v_link, 'expired:' || NEW.id) FROM public.rides r WHERE r.id = NEW.ride_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER ride_booking_expired AFTER UPDATE OF status ON public.ride_bookings FOR EACH ROW WHEN (NEW.status = 'EXPIRED' AND OLD.status IS DISTINCT FROM 'EXPIRED') EXECUTE FUNCTION private.notify_ride_expired();

-- The driver never came: the passenger closes the booking after the waiting time. The driver can question it for 14 days, and a person looks at the report.
CREATE FUNCTION public.report_driver_absent(p_booking_id UUID) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_b public.ride_bookings%ROWTYPE; v_r public.rides%ROWTYPE; v_ref TEXT;
BEGIN
  v_b := private.lock_ride_booking(p_booking_id);
  SELECT * INTO v_r FROM public.rides WHERE id = v_b.ride_id;
  IF v_b.passenger_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
  IF v_b.status <> 'CONFIRMED' OR clock_timestamp() < v_r.departure_at + make_interval(mins => greatest(15, v_r.waiting_time_minutes)) THEN
    RAISE EXCEPTION 'INVALID_STATUS: You can say this % minutes after the departure time, if the driver has not arrived', greatest(15, v_r.waiting_time_minutes) USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.set_ride_booking_status(p_booking_id, 'CANCELLED_BY_DRIVER', 'The passenger says that the driver did not come');
  INSERT INTO public.ride_safety_reports (reporter_id, reported_id, booking_id, category, details)
    VALUES (auth.uid(), v_r.rider_id, p_booking_id, 'no_show', 'The driver did not come to the pickup (sent with the button on the booking page).') RETURNING report_reference INTO v_ref;
  PERFORM private.ride_notify(v_r.rider_id, 'DRIVER_ABSENT', 'Your passenger says you did not come', 'Booking ' || v_b.booking_reference || ' was closed. If this is wrong, question it on the booking page within 14 days.', '/customer/ridemate/bookings/' || p_booking_id, 'absent:' || p_booking_id);
  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'CANCELLED_BY_DRIVER', 'report_reference', v_ref);
END $$;

-- Razorpay says that a try has failed. One notice for each payment, however often the passenger tries.
CREATE FUNCTION public.note_ride_payment_failed(p_order_id TEXT) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(bool_or(private.ride_notify(p.passenger_id, 'PAYMENT_FAILED', 'Your payment did not work', 'The payment for ' || b.booking_reference || ' did not go through. If money left your account, your bank returns it. You can try again on the booking page.', '/customer/ridemate/bookings/' || b.id, 'payfail:' || p.id)), false)
  FROM public.ride_payments p JOIN public.ride_bookings b ON b.id = p.booking_id WHERE p.gateway_order_id = p_order_id AND p.state IN ('creating', 'ready');
$$;

-- These two notices had no page. Now they open the booking.
DO $do$ DECLARE v TEXT; w TEXT; BEGIN
  v := pg_get_functiondef('public.mark_ride_payout_done(uuid,text,integer,text)'::regprocedure);
  w := replace(v, $a$' was sent to your UPI ID. UTR ' || v_utr || '.');$a$, $b$' was sent to your UPI ID. UTR ' || v_utr || '.', '/customer/ridemate/bookings/' || v_p.booking_id, 'payout:' || v_p.id);$b$);
  IF v = w THEN RAISE EXCEPTION 'mark_ride_payout_done has changed'; END IF; EXECUTE w;
  v := pg_get_functiondef('public.record_ride_refund(text,bigint)'::regprocedure);
  w := replace(v, $a$' was refunded to your original payment method.');$a$, $b$' was refunded to your original payment method.', '/customer/ridemate/bookings/' || v_p.booking_id, 'refund:' || v_p.id || ':' || p_refunded_paise);$b$);
  IF v = w THEN RAISE EXCEPTION 'record_ride_refund has changed'; END IF; EXECUTE w;
END $do$;

-- 9. Completed rides that are not paid
CREATE FUNCTION private.ride_unpaid(p_user UUID, p_days INTEGER) RETURNS TABLE (booking_id UUID, passenger_id UUID, total_paise BIGINT, completed_at TIMESTAMPTZ) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.id, b.passenger_id, (b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise)::bigint, b.completed_at FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
  WHERE b.status = 'COMPLETED' AND b.payment_timing = 'after' AND b.contribution_paise > 0 AND (p_user IS NULL OR b.passenger_id = p_user) AND b.completed_at < now() - make_interval(days => p_days)
    AND private.ride_payments_open(b.passenger_id, r.payment_mode) AND NOT private.ride_disputed(b.id)
    AND NOT EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id AND p.state NOT IN ('creating', 'ready'));
$$;
-- Free rides, booked rides and offering rides are never affected. The rule ends by itself with the payment, or while a booking is questioned.
CREATE FUNCTION private.guard_unpaid_rides() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_limit INTEGER; v_days INTEGER; v_n INTEGER;
BEGIN
  SELECT unpaid_ride_limit, unpaid_ride_days INTO v_limit, v_days FROM public.ride_feature_flags WHERE id = 1;
  IF v_limit = 0 OR NOT EXISTS (SELECT 1 FROM public.rides WHERE id = NEW.ride_id AND contribution_paise > 0) THEN RETURN NEW; END IF;
  SELECT count(*) INTO v_n FROM private.ride_unpaid(NEW.passenger_id, v_days);
  IF v_n >= v_limit THEN
    RAISE EXCEPTION 'UNPAID_RIDES: You have % ride(s) to pay. Pay them under Payments, then you can book again at once. Is an amount wrong? Question that booking on its page', v_n USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ride_unpaid_guard BEFORE INSERT ON public.ride_bookings FOR EACH ROW EXECUTE FUNCTION private.guard_unpaid_rides();

CREATE OR REPLACE FUNCTION public.get_my_ride_counts() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'notifications', (SELECT count(*) FROM public.ride_notifications WHERE user_id = auth.uid() AND NOT is_read),
    'messages', (SELECT count(*) FROM public.ride_messages m JOIN public.ride_bookings b ON b.id = m.booking_id JOIN public.rides r ON r.id = b.ride_id
      WHERE auth.uid() IN (b.passenger_id, r.rider_id) AND m.sender_id <> auth.uid() AND m.read_at IS NULL),
    'booking_requests', (SELECT count(*) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE r.rider_id = auth.uid() AND b.status = 'REQUESTED' AND b.expires_at > now()),
    'invites', (SELECT count(*) FROM public.get_my_ride_invites()),
    'unpaid', (SELECT count(*) FROM private.ride_unpaid(auth.uid(), 0)),
    'booking_paused', (SELECT f.unpaid_ride_limit > 0 AND (SELECT count(*) FROM private.ride_unpaid(auth.uid(), f.unpaid_ride_days)) >= f.unpaid_ride_limit FROM public.ride_feature_flags f WHERE f.id = 1)
  ) WHERE auth.uid() IS NOT NULL;
$$;
CREATE FUNCTION public.mark_all_ride_notices_read() RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH u AS (UPDATE public.ride_notifications SET is_read = true WHERE user_id = auth.uid() AND NOT is_read RETURNING 1) SELECT count(*)::integer FROM u;
$$;

-- 10. Reminders, every 15 minutes. The payment reminders of days 1, 3 and 7, document expiry and policies keep their own jobs.
-- Times are Indian time. Between 9 pm and 8 am only the reminder shortly before departure is sent.
CREATE FUNCTION private.ride_clock(p TIMESTAMPTZ) RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT to_char(p AT TIME ZONE 'Asia/Kolkata', 'DD Mon, HH12:MI am') || ' IST' $$;
CREATE FUNCTION private.ride_reminder_step(p_step TEXT) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n INTEGER := 0;
BEGIN
  IF p_step = 'ride_soon' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(x.u, 'RIDE_SOON', 'Your ride leaves soon', 'Ride ' || x.ref || ' leaves ' || private.ride_clock(x.at) || '.', x.link, 'soon:' || x.key || ':' || extract(epoch FROM x.at)::bigint)) INTO n
    FROM (SELECT b.passenger_id AS u, r.ride_reference AS ref, r.departure_at AS at, '/customer/ridemate/bookings/' || b.id AS link, b.id::text AS key FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
        WHERE b.status = 'CONFIRMED' AND r.status = 'PUBLISHED' AND r.departure_at BETWEEN now() + interval '15 minutes' AND now() + interval '90 minutes' AND b.created_at < now() - interval '1 hour'
      UNION ALL SELECT r.rider_id, r.ride_reference, r.departure_at, '/customer/ridemate/rides?tab=offered', r.id::text FROM public.rides r WHERE r.status = 'PUBLISHED' AND r.departure_at BETWEEN now() + interval '15 minutes' AND now() + interval '90 minutes'
        AND EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id AND b.status = 'CONFIRMED')) x;
  ELSIF p_step = 'ride_tomorrow' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(x.u, 'RIDE_TOMORROW', 'Your ride is coming up', 'Ride ' || x.ref || ' leaves ' || private.ride_clock(x.at) || CASE WHEN x.driver THEN '. Check your vehicle and your papers.' ELSE '. If you cannot come, cancel now so that somebody else can take the seat.' END, x.link, 'tomorrow:' || x.key || ':' || extract(epoch FROM x.at)::bigint)) INTO n
    FROM (SELECT b.passenger_id AS u, r.ride_reference AS ref, r.departure_at AS at, '/customer/ridemate/bookings/' || b.id AS link, b.id::text AS key, false AS driver FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id
        WHERE b.status = 'CONFIRMED' AND r.status = 'PUBLISHED' AND r.departure_at BETWEEN now() + interval '8 hours' AND now() + interval '24 hours' AND b.created_at < now() - interval '2 hours'
      UNION ALL SELECT r.rider_id, r.ride_reference, r.departure_at, '/customer/ridemate/rides?tab=offered', r.id::text, true FROM public.rides r WHERE r.status = 'PUBLISHED' AND r.departure_at BETWEEN now() + interval '8 hours' AND now() + interval '24 hours'
        AND r.created_at < now() - interval '2 hours' AND EXISTS (SELECT 1 FROM public.ride_bookings b WHERE b.ride_id = r.id AND b.status = 'CONFIRMED')) x;
  ELSIF p_step = 'response_waiting' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(r.rider_id, 'RESPONSE_WAITING', CASE WHEN x.last THEN 'A request ends soon' ELSE 'A passenger waits for your answer' END,
      'Please accept or decline ' || b.booking_reference || ' before ' || private.ride_clock(b.expires_at) || '.', '/customer/ridemate/bookings/' || b.id, CASE WHEN x.last THEN 'lastcall:' ELSE 'waiting:' END || b.id)) INTO n
    FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id CROSS JOIN LATERAL (SELECT b.expires_at < now() + interval '2 hours' AS last) x
    WHERE b.status = 'REQUESTED' AND b.expires_at > now() + interval '10 minutes' AND b.created_at < now() - interval '1 hour';
  ELSIF p_step = 'request_ending' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(b.passenger_id, 'REQUEST_ENDING', 'No answer yet', 'Your request ' || b.booking_reference || ' ends ' || private.ride_clock(b.expires_at) || ' if the driver does not answer. Have a look at other rides too.', '/customer/ridemate/bookings/' || b.id, 'ending:' || b.id)) INTO n
    FROM public.ride_bookings b WHERE b.status = 'REQUESTED' AND b.expires_at BETWEEN now() + interval '10 minutes' AND now() + interval '2 hours' AND b.created_at < now() - interval '1 hour';
  ELSIF p_step = 'verification' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(m.user_id, 'VERIFICATION_WAITING', 'Finish your verification', 'Your RideMate membership still needs a photo and an identity proof. It takes a few minutes.', '/customer/ridemate/verification', 'verify' || CASE WHEN m.created_at < now() - interval '7 days' THEN '7' ELSE '2' END)) INTO n
    FROM public.ride_members m WHERE m.membership_status = 'pending' AND m.identity_verification_status = 'unsubmitted' AND m.created_at BETWEEN now() - interval '30 days' AND now() - interval '2 days'
      AND NOT EXISTS (SELECT 1 FROM public.ride_documents d WHERE d.owner_id = m.user_id);
  ELSIF p_step = 'reviewers' THEN
    SELECT count(*) FILTER (WHERE private.ride_notify(v.user_id, 'TO_CHECK', 'Documents are waiting', w.n || CASE WHEN w.n = 1 THEN ' document waits' ELSE ' documents wait' END || ' for a check for more than a day.', '/admin/ridemate', 'waiting:' || private.ist_today())) INTO n
    FROM public.ride_reviewers v CROSS JOIN (SELECT count(*) AS n FROM public.ride_documents WHERE status IN ('pending', 'under_review') AND created_at < now() - interval '1 day') w WHERE w.n > 0;
  ELSIF p_step = 'unread' THEN
    -- Only for important notices that no e-mail has reached. The reminder itself is e-mail only and does not count as unread.
    WITH u AS (SELECT o.user_id, count(*) AS n FROM public.ride_notifications o JOIN private.ride_notice_kinds k ON k.event_type = o.event_type AND k.essential
        WHERE NOT o.is_read AND o.created_at BETWEEN now() - interval '14 days' AND now() - interval '1 day' AND NOT EXISTS (SELECT 1 FROM public.ride_deliveries d WHERE d.notice_id = o.id AND d.channel = 'email' AND d.status = 'sent') GROUP BY 1),
      s AS (INSERT INTO public.ride_notifications (user_id, event_type, title, body, link, is_read, dedupe_key)
        SELECT u.user_id, 'UNREAD_REMINDER', 'Important notices are waiting for you', 'You have ' || u.n || ' unread important ' || CASE WHEN u.n = 1 THEN 'notice' ELSE 'notices' END || ' in RideMate.', '/customer/ridemate/notifications', true, 'unread:' || to_char(private.ist_today(), 'IYYY-IW') FROM u
        ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING 1) SELECT count(*)::integer INTO n FROM s;
  END IF;
  RETURN n;
END $$;
CREATE FUNCTION private.run_ride_reminders() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_counts JSONB := '{}'; v_errors JSONB := '{}'; v_step TEXT; v_hour INTEGER := extract(hour FROM now() AT TIME ZONE 'Asia/Kolkata');
BEGIN
  IF EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND maintenance_mode) THEN v_counts := '{"paused": 1}';
  ELSE
    FOREACH v_step IN ARRAY CASE WHEN v_hour BETWEEN 8 AND 20 THEN ARRAY['ride_soon', 'ride_tomorrow', 'response_waiting', 'request_ending', 'verification', 'reviewers', 'unread'] ELSE ARRAY['ride_soon'] END LOOP
      BEGIN -- one step that fails does not stop the others
        v_counts := v_counts || jsonb_build_object(v_step, private.ride_reminder_step(v_step));
      EXCEPTION WHEN OTHERS THEN v_errors := v_errors || jsonb_build_object(v_step, left(SQLERRM, 200)); END;
    END LOOP;
  END IF;
  INSERT INTO public.ride_reminder_runs (counts, errors) VALUES (v_counts, v_errors);
  DELETE FROM public.ride_reminder_runs WHERE ran_at < now() - interval '30 days';
  RETURN jsonb_build_object('counts', v_counts, 'errors', v_errors);
END $$;

-- 11. Invitations: a link that members send themselves. No reward, no message from us, and the inviter only sees a number.
CREATE FUNCTION public.get_my_ride_invite() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_code TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = auth.uid() AND membership_status IN ('pending', 'active')) THEN RAISE EXCEPTION 'FORBIDDEN: Join RideMate first' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_invite_links (user_id, code) VALUES (auth.uid(), left(replace(gen_random_uuid()::text, '-', ''), 10)) ON CONFLICT (user_id) DO NOTHING;
  SELECT code INTO v_code FROM public.ride_invite_links WHERE user_id = auth.uid();
  RETURN jsonb_build_object('code', v_code, 'joined', (SELECT count(*) FROM public.ride_invite_uses WHERE inviter_id = auth.uid()),
    'communities', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind) ORDER BY c.name), '[]') FROM public.ride_college_verifications v JOIN public.ride_colleges c ON c.id = v.college_id AND c.is_active
      WHERE v.user_id = auth.uid() AND v.status = 'approved' AND (v.expires_at IS NULL OR v.expires_at > now()) AND EXISTS (SELECT 1 FROM public.ride_feature_flags f WHERE f.id = 1 AND f.college_rides_enabled)));
END $$;
CREATE FUNCTION public.use_ride_invite(p_code TEXT) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_inviter UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = auth.uid() AND created_at > now() - interval '1 day') THEN RETURN false; END IF;
  SELECT l.user_id INTO v_inviter FROM public.ride_invite_links l JOIN public.ride_members m ON m.user_id = l.user_id AND m.membership_status IN ('pending', 'active') WHERE l.code = lower(trim(p_code)) AND l.user_id <> auth.uid();
  IF v_inviter IS NULL THEN RETURN false; END IF;
  INSERT INTO public.ride_invite_uses (new_member_id, inviter_id) VALUES (auth.uid(), v_inviter) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $$;

-- 12. Codes by SMS. Off, and the Edge Function refuses to work without a provider. A number counts as confirmed only after the right code, or after a reviewer has called.
CREATE FUNCTION public.start_ride_phone_code(p_user UUID) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_phone TEXT; v_code TEXT; v_salt UUID := gen_random_uuid(); c private.ride_phone_codes%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ride_feature_flags WHERE id = 1 AND sms_codes_enabled) THEN RAISE EXCEPTION 'SMS_OFF: Codes by SMS are not available yet' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = p_user AND membership_status IN ('pending', 'active')) THEN RAISE EXCEPTION 'FORBIDDEN: Join RideMate first' USING ERRCODE = 'P0001'; END IF;
  SELECT right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) INTO v_phone FROM public.profiles WHERE id = p_user;
  IF coalesce(v_phone, '') !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'PHONE_REQUIRED: Add your Indian mobile number to your profile first' USING ERRCODE = 'P0001'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_sms', 0));
  SELECT * INTO c FROM private.ride_phone_codes WHERE user_id = p_user;
  IF c.last_sent_at > now() - interval '1 minute' THEN RAISE EXCEPTION 'RATE_LIMITED: Wait a minute before you ask for another code' USING ERRCODE = 'P0001'; END IF;
  IF (c.day = private.ist_today() AND c.sent_today >= 4) OR (SELECT coalesce(sum(sent_today), 0) FROM private.ride_phone_codes WHERE day = private.ist_today() AND phone = v_phone) >= 4
    OR (SELECT coalesce(sum(sent_today), 0) FROM private.ride_phone_codes WHERE day = private.ist_today()) >= 200 THEN RAISE EXCEPTION 'RATE_LIMITED: No more codes today. Please try tomorrow' USING ERRCODE = 'P0001'; END IF;
  v_code := lpad(((('x' || encode(substr(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 1, 4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  INSERT INTO private.ride_phone_codes (user_id, phone, code_hash, salt, expires_at, day, sent_today, last_sent_at) VALUES (p_user, v_phone, sha256(convert_to(v_salt::text || v_code, 'UTF8')), v_salt, now() + interval '10 minutes', private.ist_today(), 1, now())
    ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone, code_hash = EXCLUDED.code_hash, salt = EXCLUDED.salt, expires_at = EXCLUDED.expires_at, attempts = 0, last_sent_at = now(),
      sent_today = CASE WHEN private.ride_phone_codes.day = EXCLUDED.day THEN private.ride_phone_codes.sent_today + 1 ELSE 1 END, day = EXCLUDED.day;
  RETURN jsonb_build_object('phone', v_phone, 'code', v_code);
END $$;
CREATE FUNCTION public.confirm_ride_phone_code(p_code TEXT) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c private.ride_phone_codes%ROWTYPE; v_now TEXT; v_phone TEXT;
BEGIN
  SELECT * INTO c FROM private.ride_phone_codes WHERE user_id = auth.uid() FOR UPDATE;
  SELECT phone INTO v_phone FROM public.profiles WHERE id = auth.uid();
  v_now := right(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g'), 10);
  IF c.user_id IS NULL OR c.code_hash IS NULL OR c.expires_at <= now() OR c.attempts >= 5 OR c.phone <> v_now THEN RETURN jsonb_build_object('confirmed', false, 'ended', true); END IF;
  IF p_code IS NULL OR sha256(convert_to(c.salt::text || trim(p_code), 'UTF8')) <> c.code_hash THEN
    UPDATE private.ride_phone_codes SET attempts = attempts + 1 WHERE user_id = auth.uid();
    RETURN jsonb_build_object('confirmed', false, 'ended', c.attempts >= 4);
  END IF;
  UPDATE private.ride_phone_codes SET code_hash = NULL WHERE user_id = auth.uid();
  UPDATE public.ride_members SET phone_verified_at = now(), verified_phone = trim(v_phone), updated_at = now() WHERE user_id = auth.uid();
  PERFORM private.ride_audit(auth.uid(), 'CONFIRM_PHONE', 'ride_members', auth.uid(), 'phone', 'pending', 'approved', 'Code by SMS');
  PERFORM private.after_ride_review(auth.uid());
  RETURN jsonb_build_object('confirmed', true);
END $$;

-- 13. For the administrator
CREATE FUNCTION public.set_ride_communication(p_email BOOLEAN, p_push BOOLEAN, p_sms BOOLEAN, p_unpaid_limit INTEGER, p_unpaid_days INTEGER, p_note TEXT DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_old JSONB; v_new JSONB;
BEGIN
  IF p_unpaid_limit NOT BETWEEN 0 AND 20 OR p_unpaid_days NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Use 0 to 20 rides and 1 to 60 days' USING ERRCODE = 'P0001'; END IF;
  SELECT jsonb_build_object('email', notice_email_enabled, 'push', notice_push_enabled, 'sms', sms_codes_enabled, 'unpaid_limit', unpaid_ride_limit, 'unpaid_days', unpaid_ride_days) INTO v_old FROM public.ride_feature_flags WHERE id = 1 FOR UPDATE;
  UPDATE public.ride_feature_flags SET notice_email_enabled = coalesce(p_email, notice_email_enabled), notice_push_enabled = coalesce(p_push, notice_push_enabled), sms_codes_enabled = coalesce(p_sms, sms_codes_enabled),
    unpaid_ride_limit = coalesce(p_unpaid_limit, unpaid_ride_limit), unpaid_ride_days = coalesce(p_unpaid_days, unpaid_ride_days), updated_by = v_admin, updated_at = now() WHERE id = 1
    RETURNING jsonb_build_object('email', notice_email_enabled, 'push', notice_push_enabled, 'sms', sms_codes_enabled, 'unpaid_limit', unpaid_ride_limit, 'unpaid_days', unpaid_ride_days) INTO v_new;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SET_COMMUNICATION', 'communication', jsonb_build_object('from', v_old, 'to', v_new, 'note', private.ride_note(p_note)));
  RETURN v_new;
END $$;
CREATE FUNCTION public.get_ride_communication() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_jobs JSONB := '[]';
BEGIN
  PERFORM private.require_ride_admin();
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE $q$ SELECT coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'last_at', l.start_time, 'last_status', l.status, 'runs', c.n, 'failed', c.bad, 'message', (SELECT left(to_jsonb(d)->>'return_message', 200) FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.status = 'failed' ORDER BY d.runid DESC LIMIT 1)) ORDER BY j.jobname), '[]')
      FROM cron.job j LEFT JOIN LATERAL (SELECT start_time, status FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.runid DESC LIMIT 1) l ON true
      CROSS JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE d.status = 'failed') AS bad FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.start_time > now() - interval '7 days') c
      WHERE j.active AND j.jobname ~ '^ridemate-(reminders|deliveries|payment-reminder|document-expiry|policy-reminder|expire)' $q$ INTO v_jobs;
  END IF;
  RETURN (SELECT jsonb_build_object('email', f.notice_email_enabled, 'push', f.notice_push_enabled, 'push_ready', f.push_public_key IS NOT NULL, 'sms', f.sms_codes_enabled, 'unpaid_limit', f.unpaid_ride_limit, 'unpaid_days', f.unpaid_ride_days) FROM public.ride_feature_flags f WHERE f.id = 1)
    || jsonb_build_object('super', private.is_ride_super_admin(), 'jobs', v_jobs,
      -- The last 30 days, counted from the history
      'counts', (SELECT coalesce(jsonb_object_agg(k, n), '{}') FROM (SELECT channel || '_' || coalesce(outcome, status) AS k, count(*) AS n FROM public.ride_deliveries WHERE created_at > now() - interval '30 days' GROUP BY 1) x),
      'notices', (SELECT count(*) FROM public.ride_notifications WHERE created_at > now() - interval '30 days'), 'unread', (SELECT count(*) FROM public.ride_notifications WHERE created_at > now() - interval '30 days' AND NOT is_read),
      'runs', (SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id DESC), '[]') FROM (SELECT id, ran_at, counts, errors FROM public.ride_reminder_runs ORDER BY id DESC LIMIT 8) r),
      'members', (SELECT jsonb_build_object('all', count(*), 'rides_off', count(*) FILTER (WHERE NOT p.rides), 'chat_off', count(*) FILTER (WHERE NOT p.chat), 'email_off', count(*) FILTER (WHERE NOT p.email), 'push_off', count(*) FILTER (WHERE NOT p.push), 'promotions_on', count(*) FILTER (WHERE p.promotions),
        'with_device', count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.ride_push_devices d WHERE d.user_id = m.user_id))) FROM public.ride_members m LEFT JOIN public.ride_notice_preferences p ON p.user_id = m.user_id WHERE m.membership_status IN ('pending', 'active')),
      'unpaid', (SELECT jsonb_build_object('rides', count(*), 'paise', coalesce(sum(total_paise), 0), 'members', count(DISTINCT passenger_id)) FROM private.ride_unpaid(NULL, 0)),
      'announcements', (SELECT coalesce(jsonb_agg(to_jsonb(a) - 'created_by' ORDER BY a.created_at DESC), '[]') FROM (SELECT * FROM public.ride_announcements ORDER BY created_at DESC LIMIT 20) a));
END $$;
CREATE FUNCTION public.get_ride_deliveries(p_channel TEXT DEFAULT NULL, p_status TEXT DEFAULT NULL, p_offset INTEGER DEFAULT 0) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('id', d.id, 'channel', d.channel, 'status', d.status, 'outcome', d.outcome, 'error', d.error, 'attempts', d.attempts, 'event', d.event_type, 'title', n.title, 'member', m.display_name, 'created_at', d.created_at, 'sent_at', d.sent_at)
    FROM public.ride_deliveries d JOIN public.ride_notifications n ON n.id = d.notice_id LEFT JOIN public.ride_members m ON m.user_id = d.user_id
    WHERE (p_channel IS NULL OR d.channel = p_channel) AND (p_status IS NULL OR d.status = p_status OR (p_status = 'failed' AND d.outcome IN ('bounced', 'blocked')))
    ORDER BY d.created_at DESC, d.id LIMIT 30 OFFSET greatest(0, p_offset);
END $$;
CREATE FUNCTION public.retry_ride_delivery(p_id UUID) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin();
BEGIN
  UPDATE public.ride_deliveries SET status = 'pending', attempts = 0, next_try_at = now(), error = NULL WHERE id = p_id AND status = 'failed';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_STATUS: Only a failed message can be sent again' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'RETRY_DELIVERY', p_id::text, '{}');
  PERFORM private.kick_ride_deliveries();
END $$;
CREATE FUNCTION public.get_ride_unpaid(p_offset INTEGER DEFAULT 0) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN QUERY SELECT jsonb_build_object('booking_reference', b.booking_reference, 'user_id', u.passenger_id, 'passenger', m.display_name, 'total_paise', u.total_paise, 'completed_at', u.completed_at, 'test', r.payment_mode = 'test',
      'reminders', (SELECT count(*) FROM public.ride_notifications n WHERE n.user_id = u.passenger_id AND n.dedupe_key IN ('pay1:' || b.id, 'pay3:' || b.id, 'pay7:' || b.id)), 'member_unpaid', count(*) OVER (PARTITION BY u.passenger_id))
    FROM private.ride_unpaid(NULL, 0) u JOIN public.ride_bookings b ON b.id = u.booking_id JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_members m ON m.user_id = u.passenger_id
    ORDER BY u.completed_at LIMIT 30 OFFSET greatest(0, p_offset);
END $$;
CREATE FUNCTION public.send_ride_announcement(p_kind TEXT, p_audience TEXT, p_title TEXT, p_body TEXT, p_link TEXT DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_id UUID; v_n INTEGER; v_link TEXT := nullif(trim(coalesce(p_link, '')), '');
BEGIN
  IF coalesce(p_kind, '') NOT IN ('service', 'promotion') OR coalesce(p_audience, '') NOT IN ('everyone', 'drivers') OR length(trim(coalesce(p_title, ''))) NOT BETWEEN 3 AND 80 OR length(trim(coalesce(p_body, ''))) NOT BETWEEN 5 AND 400 OR v_link !~ '^/[A-Za-z0-9/_?=&#-]*$' OR v_link LIKE '//%' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Write a title (3 to 80 letters) and a text (5 to 400). A link has to start with / and stay on this website' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_announcement', 0));
  IF (SELECT count(*) FROM public.ride_announcements WHERE created_at > now() - CASE p_kind WHEN 'promotion' THEN interval '7 days' ELSE interval '1 day' END AND kind = p_kind) >= 3 THEN
    RAISE EXCEPTION 'RATE_LIMITED: At most 3 announcements a day and 3 promotions a week' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ride_announcements (kind, audience, title, body, link, created_by) VALUES (p_kind, p_audience, trim(p_title), trim(p_body), v_link, v_admin) RETURNING id INTO v_id;
  INSERT INTO public.ride_notifications (user_id, event_type, title, body, link, dedupe_key)
    SELECT m.user_id, CASE p_kind WHEN 'promotion' THEN 'PROMOTION' ELSE 'ANNOUNCEMENT' END, trim(p_title), trim(p_body), coalesce(v_link, '/customer/ridemate'), 'announcement:' || v_id
    FROM public.ride_members m LEFT JOIN public.ride_notice_preferences p ON p.user_id = m.user_id
    WHERE m.membership_status IN ('pending', 'active') AND (p_kind = 'service' OR p.promotions) AND (p_audience = 'everyone' OR EXISTS (SELECT 1 FROM public.ride_vehicles v WHERE v.owner_id = m.user_id AND v.is_active));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.ride_announcements SET recipients = v_n WHERE id = v_id;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'SEND_ANNOUNCEMENT', v_id::text, jsonb_build_object('kind', p_kind, 'audience', p_audience, 'title', trim(p_title), 'recipients', v_n));
  RETURN jsonb_build_object('id', v_id, 'recipients', v_n);
END $$;
CREATE FUNCTION public.withdraw_ride_announcement(p_id UUID) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_super_admin(); v_n INTEGER;
BEGIN
  UPDATE public.ride_announcements SET withdrawn_at = now() WHERE id = p_id AND withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  DELETE FROM public.ride_notifications WHERE dedupe_key = 'announcement:' || p_id AND event_type IN ('ANNOUNCEMENT', 'PROMOTION');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES (v_admin, 'WITHDRAW_ANNOUNCEMENT', p_id::text, jsonb_build_object('removed', v_n));
  RETURN v_n;
END $$;
-- A real message to the administrator who asks, to see that e-mail and browser notices arrive.
CREATE FUNCTION public.send_ride_test_notice() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_admin UUID := private.require_ride_admin(); v_id UUID;
BEGIN
  IF (SELECT count(*) FROM public.ride_notifications WHERE user_id = v_admin AND event_type = 'DELIVERY_TEST' AND created_at > now() - interval '1 hour') >= 5 THEN RAISE EXCEPTION 'RATE_LIMITED: At most 5 tests in an hour' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.ride_notifications (user_id, event_type, title, body, link) VALUES (v_admin, 'DELIVERY_TEST', 'Test from RideMate', 'This message shows that RideMate notices reach you.', '/admin/ridemate?section=communication') RETURNING id INTO v_id;
  RETURN jsonb_build_object('email', EXISTS (SELECT 1 FROM public.ride_deliveries WHERE notice_id = v_id AND channel = 'email'), 'devices', (SELECT count(*) FROM public.ride_deliveries WHERE notice_id = v_id AND channel = 'push'));
END $$;

-- 14. Who may call what
DO $do$ DECLARE f RECORD; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname AS n, s.nspname AS s FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE (s.nspname = 'private' AND p.proname IN ('kick_ride_deliveries', 'queue_ride_notice', 'ride_notice_facts', 'notify_ride_expired', 'ride_unpaid', 'guard_unpaid_rides', 'ride_clock', 'ride_reminder_step', 'run_ride_reminders'))
    OR (s.nspname = 'public' AND p.proname IN ('claim_ride_deliveries', 'finish_ride_delivery', 'claim_ride_email_checks', 'set_ride_email_outcome', 'save_ride_push_key', 'get_ride_push_key', 'note_ride_payment_failed', 'start_ride_phone_code',
      'get_my_ride_notice_settings', 'set_my_ride_notice_setting', 'save_ride_push_device', 'delete_ride_push_device', 'report_driver_absent', 'get_my_ride_counts', 'mark_all_ride_notices_read', 'get_my_ride_invite', 'use_ride_invite', 'confirm_ride_phone_code',
      'set_ride_communication', 'get_ride_communication', 'get_ride_deliveries', 'retry_ride_delivery', 'get_ride_unpaid', 'send_ride_announcement', 'withdraw_ride_announcement', 'send_ride_test_notice')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    IF f.n IN ('claim_ride_deliveries', 'finish_ride_delivery', 'claim_ride_email_checks', 'set_ride_email_outcome', 'save_ride_push_key', 'get_ride_push_key', 'note_ride_payment_failed', 'start_ride_phone_code') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
    ELSIF f.s = 'public' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
  END LOOP;
END $do$;

DO $do$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    PERFORM cron.schedule('ridemate-reminders-every-15-minutes', '7,22,37,52 * * * *', 'SELECT private.run_ride_reminders()');
    -- Nothing is called while nothing is due.
    PERFORM cron.schedule('ridemate-deliveries-every-minute', '* * * * *', $job$SELECT private.kick_ride_deliveries() WHERE EXISTS (SELECT 1 FROM public.ride_deliveries WHERE status IN ('pending', 'processing') AND next_try_at <= now())
      OR EXISTS (SELECT 1 FROM public.ride_deliveries WHERE channel = 'email' AND status = 'sent' AND outcome IS NULL AND outcome_check_at <= now())$job$);
  END IF;
END $do$;
