-- Owner-Only Script: Set Primary Administrator Contact
-- Replace '<TARGET_ADMIN_UUID>' with an existing verified admin UUID.
BEGIN;

SELECT pg_advisory_xact_lock(hashtext('set_primary_admin'));

DO $$
DECLARE
  v_target UUID := '<TARGET_ADMIN_UUID>'::uuid;
  v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.user_roles WHERE user_id = v_target;
  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Target user must already be an admin';
  END IF;

  UPDATE public.user_roles SET is_primary_admin = false WHERE is_primary_admin = true;
  UPDATE public.user_roles SET is_primary_admin = true WHERE user_id = v_target;

  INSERT INTO public.audit_logs (actor_id, action, table_name, record_id, details)
  VALUES (v_target, 'SET_PRIMARY_ADMIN', 'user_roles', v_target, '{}'::jsonb);
END;
$$;

COMMIT;
