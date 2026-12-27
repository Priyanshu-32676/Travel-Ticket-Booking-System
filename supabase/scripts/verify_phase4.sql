-- Read-only Phase 4 Verification Script for Supabase SQL Editor

-- 1. Verify all 9 public RPCs and 3 private helpers exist with SECURITY DEFINER & search_path = ''
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer,
       p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN (
  'create_booking','start_booking_review','create_quotation','update_quotation',
  'send_quotation','accept_quotation','reject_quotation','expire_quotations','cancel_booking'
))
OR (n.nspname = 'private' AND p.proname IN ('log_booking_status','log_audit','notify_user'))
ORDER BY n.nspname, p.proname;

-- 2. Verify private helpers are NOT executable by anon/authenticated/PUBLIC
SELECT routine_schema, routine_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'private'
  AND routine_name IN ('log_booking_status','log_audit','notify_user')
  AND grantee IN ('PUBLIC','anon','authenticated');

-- 3. Verify agency_settings configuration count (Read-only)
SELECT count(*) AS agency_settings_count FROM public.agency_settings;
