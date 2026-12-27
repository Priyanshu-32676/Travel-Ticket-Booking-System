-- Owner-Only First Admin Provisioning Script
-- Run manually in Supabase SQL Editor by the project owner.
-- Replace '<TARGET_USER_UUID>' with the verified auth.users.id UUID.

BEGIN;

SELECT pg_advisory_xact_lock(hashtext('provision_first_admin'));

DO $$
DECLARE
  v_target_user_id UUID := '<TARGET_USER_UUID>'::uuid;
  v_email_confirmed TIMESTAMPTZ;
  v_current_role TEXT;
  v_admin_count INTEGER;
BEGIN
  SELECT email_confirmed_at INTO v_email_confirmed
  FROM auth.users
  WHERE id = v_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user does not exist in auth.users';
  END IF;

  IF v_email_confirmed IS NULL THEN
    RAISE EXCEPTION 'Target user email must be verified before admin promotion';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_target_user_id) THEN
    RAISE EXCEPTION 'Target user profile does not exist';
  END IF;

  SELECT role INTO v_current_role
  FROM public.user_roles
  WHERE user_id = v_target_user_id;

  IF v_current_role IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'Target user must have an existing customer role';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM public.user_roles
  WHERE role = 'admin';

  IF v_admin_count > 0 THEN
    RAISE EXCEPTION 'Initial admin already exists. Use admin_invitations for additional admins.';
  END IF;

  UPDATE public.user_roles
  SET role = 'admin'
  WHERE user_id = v_target_user_id;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, details)
  VALUES (
    v_target_user_id,
    'PROVISION_FIRST_ADMIN',
    'user_roles',
    v_target_user_id,
    jsonb_build_object('method', 'owner_sql_script')
  );
END;
$$;

COMMIT;
