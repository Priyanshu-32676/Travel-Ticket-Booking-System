-- A customer asks to delete the whole account, on the website or in the app. A Super Admin carries it out, because open trips and payments come first.
-- Bookings, payments, receipts, tickets, refunds and the audit log stay: they are records for tax and disputes, and then hold an id instead of a name.
-- Passenger names stay only on trips that were paid for.
CREATE TABLE public.account_deletions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE DEFAULT 'DEL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT CHECK (length(reason) <= 500 AND reason !~ '[<>]'),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'withdrawn', 'refused', 'done')),
  note TEXT CHECK (length(note) <= 500 AND note !~ '[<>]'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX account_deletions_one_open ON public.account_deletions (user_id) WHERE status = 'open';
CREATE INDEX account_deletions_by_day ON public.account_deletions (created_at DESC);
CREATE INDEX account_deletions_closer ON public.account_deletions (closed_by) WHERE closed_by IS NOT NULL;
ALTER TABLE public.account_deletions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletions FROM PUBLIC, anon, authenticated;

-- What has to end first. 'staff', 'trip', 'payment', 'refund', and for RideMate 'ride', 'payment', 'case', 'decision'.
CREATE FUNCTION private.account_blocks(p_user UUID) RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ARRAY(SELECT DISTINCT x FROM unnest(ARRAY[
    CASE WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p_user AND r.role = 'admin') THEN 'staff' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.customer_id = p_user AND b.status NOT IN ('cancelled', 'quotation_rejected') AND coalesce(b.return_date, b.journey_date) >= (now() AT TIME ZONE 'Asia/Kolkata')::date) THEN 'trip' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.customer_id = p_user AND b.status IN ('receipt_submitted', 'payment_verification', 'payment_verified', 'booking_in_progress')) THEN 'payment' END,
    CASE WHEN EXISTS (SELECT 1 FROM public.refund_cases c WHERE c.customer_id = p_user AND c.status NOT IN ('REJECTED', 'REFUNDED')) THEN 'refund' END]
    || private.ride_erasure_blocks(p_user)) x WHERE x IS NOT NULL ORDER BY x) $$;

CREATE FUNCTION private.deletion_json(d public.account_deletions) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', d.id, 'reference', d.reference, 'status', d.status, 'reason', d.reason, 'note', d.note, 'created_at', d.created_at, 'closed_at', d.closed_at,
    'blocks', CASE WHEN d.status = 'open' THEN to_jsonb(private.account_blocks(d.user_id)) ELSE '[]'::jsonb END) $$;

-- The customer's own request. NULL when there is none.
CREATE FUNCTION public.get_my_account_deletion() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.deletion_json(d) FROM public.account_deletions d WHERE d.user_id = auth.uid() ORDER BY d.created_at DESC LIMIT 1 $$;

CREATE FUNCTION public.request_account_deletion(p_reason TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := auth.uid(); d public.account_deletions%ROWTYPE;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.need_identity();
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_me AND role = 'admin') THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: A staff account is closed by a Super Admin' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.account_deletions (user_id, reason) VALUES (v_me, nullif(trim(p_reason), '')) ON CONFLICT (user_id) WHERE status = 'open' DO NOTHING RETURNING * INTO d;
  IF NOT FOUND THEN RETURN public.get_my_account_deletion(); END IF; -- asked twice: the first request counts
  PERFORM private.log_audit(v_me, 'ASK_ACCOUNT_DELETION', 'account_deletions', d.id, jsonb_build_object('reference', d.reference));
  PERFORM private.ride_notify(r.user_id, 'SYSTEM_ALERT', 'A customer wants to delete the account', 'Request ' || d.reference || '. Open Account deletions to answer it.', '/admin/account-deletions', 'deletion:' || d.id) FROM public.ride_reviewers r WHERE r.is_super_admin;
  RETURN private.deletion_json(d);
END $$;

CREATE FUNCTION public.withdraw_account_deletion() RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID;
BEGIN
  UPDATE public.account_deletions SET status = 'withdrawn', closed_at = now() WHERE user_id = auth.uid() AND status = 'open' RETURNING id INTO v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: There is no open request' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.log_audit(auth.uid(), 'WITHDRAW_ACCOUNT_DELETION', 'account_deletions', v_id, '{}'::jsonb);
  RETURN public.get_my_account_deletion();
END $$;

CREATE FUNCTION public.get_account_deletions() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.need_admin();
  RETURN jsonb_build_object('super', coalesce(private.is_ride_super_admin(), false), 'rows', (SELECT coalesce(jsonb_agg(private.deletion_json(d) || jsonb_build_object('name', p.full_name, 'email', CASE WHEN d.status = 'done' THEN NULL ELSE u.email END, 'closed_by', c.full_name,
      'bookings', (SELECT count(*) FROM public.bookings b WHERE b.customer_id = d.user_id), 'ridemate', EXISTS (SELECT 1 FROM public.ride_members m WHERE m.user_id = d.user_id)) ORDER BY d.status <> 'open', d.created_at DESC), '[]'::jsonb)
    FROM (SELECT * FROM public.account_deletions ORDER BY status <> 'open', created_at DESC LIMIT 200) d JOIN public.profiles p ON p.id = d.user_id JOIN auth.users u ON u.id = d.user_id LEFT JOIN public.profiles c ON c.id = d.closed_by));
END $$;

-- p_delete = false refuses the request, with a written reason that the customer reads.
CREATE FUNCTION public.finish_account_deletion(p_id UUID, p_delete BOOLEAN, p_note TEXT DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); d public.account_deletions%ROWTYPE; v_blocks TEXT[]; v_ride JSONB; v_note TEXT := nullif(trim(p_note), ''); v_table TEXT;
BEGIN
  PERFORM private.need_identity();
  SELECT * INTO d FROM public.account_deletions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Request not found' USING ERRCODE = 'P0001'; END IF;
  IF d.status <> 'open' THEN RAISE EXCEPTION 'INVALID_STATE: This request is already closed' USING ERRCODE = 'P0001'; END IF;
  IF p_delete IS NOT TRUE THEN
    IF length(coalesce(v_note, '')) < 5 THEN RAISE EXCEPTION 'VALIDATION_ERROR: Write why the account cannot be deleted' USING ERRCODE = 'P0001'; END IF;
    UPDATE public.account_deletions SET status = 'refused', note = v_note, closed_at = now(), closed_by = v_me WHERE id = d.id;
    PERFORM private.notify_user(d.user_id, NULL, 'Your account was not deleted', 'Request ' || d.reference || ': ' || v_note);
    PERFORM private.log_audit(v_me, 'REFUSE_ACCOUNT_DELETION', 'account_deletions', d.id, jsonb_build_object('reference', d.reference));
    RETURN jsonb_build_object('status', 'refused');
  END IF;
  v_blocks := private.account_blocks(d.user_id);
  IF v_blocks <> '{}' THEN RETURN jsonb_build_object('status', 'open', 'blocks', to_jsonb(v_blocks)); END IF;

  IF EXISTS (SELECT 1 FROM public.ride_members WHERE user_id = d.user_id) THEN v_ride := public.erase_ride_member(d.user_id, 'Account deletion ' || d.reference, true); END IF;
  DELETE FROM public.passengers p USING public.bookings b WHERE b.id = p.booking_id AND b.customer_id = d.user_id AND NOT EXISTS (SELECT 1 FROM public.payments y WHERE y.booking_id = b.id);
  UPDATE public.bookings SET special_requirements = NULL WHERE customer_id = d.user_id AND special_requirements IS NOT NULL;
  DELETE FROM public.saved_passengers WHERE user_id = d.user_id;
  DELETE FROM public.notifications WHERE user_id = d.user_id;
  DELETE FROM public.email_outbox WHERE recipient_user_id = d.user_id;
  DELETE FROM public.service_waitlist WHERE user_id = d.user_id;
  DELETE FROM public.coupon_people WHERE user_id = d.user_id;
  UPDATE public.profiles SET full_name = 'Deleted customer', phone = NULL WHERE id = d.user_id;

  -- The sign-in: every device is signed out, the address is free for a new account, and nobody can sign in here again.
  FOREACH v_table IN ARRAY ARRAY['sessions', 'identities', 'mfa_factors', 'one_time_tokens'] LOOP
    IF to_regclass('auth.' || v_table) IS NOT NULL THEN EXECUTE format('DELETE FROM auth.%I WHERE user_id = $1', v_table) USING d.user_id; END IF;
  END LOOP;
  UPDATE auth.users SET email = 'deleted-' || d.user_id || '@deleted.invalid', phone = NULL, encrypted_password = NULL, raw_user_meta_data = '{}'::jsonb, email_change = '', phone_change = '',
    confirmation_token = '', recovery_token = '', email_change_token_new = '', email_change_token_current = '', phone_change_token = '', reauthentication_token = '', banned_until = now() + interval '100 years', updated_at = now() WHERE id = d.user_id;

  UPDATE public.account_deletions SET status = 'done', reason = NULL, note = v_note, closed_at = now(), closed_by = v_me WHERE id = d.id;
  PERFORM private.log_audit(v_me, 'DELETE_ACCOUNT', 'account_deletions', d.id, jsonb_build_object('reference', d.reference));
  RETURN jsonb_build_object('status', 'done', 'name_kept_until', v_ride->'name_kept_until');
END $$;

REVOKE ALL ON FUNCTION private.account_blocks(UUID), private.deletion_json(public.account_deletions), public.get_my_account_deletion(), public.request_account_deletion(TEXT), public.withdraw_account_deletion(),
  public.get_account_deletions(), public.finish_account_deletion(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_account_deletion(), public.request_account_deletion(TEXT), public.withdraw_account_deletion(), public.get_account_deletions(), public.finish_account_deletion(UUID, BOOLEAN, TEXT) TO authenticated;
