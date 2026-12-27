-- Read-only Phase 3 Verification Script for Supabase SQL Editor
-- Expected results are noted in comments above each query.

-- 1. Verify RLS enabled on all 13 public tables (Expected: 13 rows, all rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Verify RLS policies exist (Expected: 11 policies across 11 tables; 0 on audit_logs & admin_invitations)
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Verify signup trigger on auth.users (Expected: 1 row, tgenabled = 'O')
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'auth.users'::regclass
  AND tgname = 'on_auth_user_created';

-- 4. Verify private functions, SECURITY DEFINER, and search_path (Expected: 4 functions, prosecdef = true, proconfig = '{search_path=}')
SELECT p.proname, p.prosecdef, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
ORDER BY p.proname;

-- 5. Verify column-level UPDATE grants on profiles (Expected: only full_name, phone for authenticated)
SELECT column_name, grantee, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'profiles' AND privilege_type = 'UPDATE';

-- 6. Verify no direct access to audit_logs or admin_invitations (Expected: 0 rows)
SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('audit_logs', 'admin_invitations')
  AND grantee IN ('anon', 'authenticated', 'PUBLIC');

-- 7. Existing Auth Account Consistency (Counts only, no PII)
SELECT
  (SELECT count(*) FROM auth.users) AS auth_users_count,
  (SELECT count(*) FROM public.profiles) AS profiles_count,
  (SELECT count(*) FROM public.user_roles WHERE role = 'customer') AS customer_roles_count,
  (SELECT count(*) FROM public.user_roles WHERE role = 'admin') AS admin_roles_count,
  (SELECT count(*) FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE p.id IS NULL) AS users_missing_profiles,
  (SELECT count(*) FROM auth.users u LEFT JOIN public.user_roles ur ON ur.user_id = u.id WHERE ur.user_id IS NULL) AS users_missing_roles;
