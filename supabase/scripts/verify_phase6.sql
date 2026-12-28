-- Read-only Phase 6 Verification Script for Supabase SQL Editor
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('confirmed-tickets', 'agency-assets');

SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime' AND tablename = 'notifications';

SELECT n.nspname, p.proname, p.prosecdef, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN (
  'start_booking_processing','confirm_booking','update_agency_settings','mark_notification_read',
  'finalize_ticket_upload','finalize_agency_asset','create_admin_invitation_record','accept_admin_invitation_tx'
))
ORDER BY p.proname;
