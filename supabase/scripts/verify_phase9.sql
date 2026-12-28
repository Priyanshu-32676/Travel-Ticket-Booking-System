-- Read-only Phase 9 Verification Script
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'refunds';
SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'refund-proofs';
SELECT proname, prosecdef, proconfig FROM pg_proc WHERE proname IN ('initiate_refund','submit_refund_upi','lock_refund_destination','complete_refund');
