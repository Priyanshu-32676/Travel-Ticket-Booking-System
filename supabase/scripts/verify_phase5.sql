-- Read-only Phase 5 Verification Script for Supabase SQL Editor
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'payment-receipts';

SELECT n.nspname, p.proname, p.prosecdef, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('start_payment_verification', 'verify_payment', 'reject_payment'))
   OR (n.nspname = 'private' AND p.proname = 'finalize_payment_submission')
ORDER BY n.nspname, p.proname;
