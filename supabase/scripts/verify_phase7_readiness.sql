-- Read-only Phase 7 Readiness Verification Script for Supabase SQL Editor
SELECT
  (SELECT count(*) FROM public.user_roles WHERE role = 'customer') AS customers,
  (SELECT count(*) FROM public.user_roles WHERE role = 'admin') AS admins,
  (SELECT count(*) FROM public.user_roles WHERE role = 'admin' AND is_primary_admin = true) AS primary_admins,
  (SELECT count(*) FROM public.agency_settings) AS agency_settings_count,
  (SELECT count(*) FROM public.admin_payment_profiles) AS admin_payment_profiles_count;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('payment-receipts', 'confirmed-tickets', 'agency-assets');

SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
