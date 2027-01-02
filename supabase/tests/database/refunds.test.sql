-- Phase 9 Database Tests (pgTAP)
BEGIN;
SELECT plan(5);
SELECT has_table('public', 'refunds', 'refunds table exists');
SELECT is((SELECT rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'refunds'), true, 'RLS enabled on refunds');
SELECT has_function('public', 'initiate_refund', ARRAY['uuid','text'], 'initiate_refund exists');
SELECT has_function('public', 'complete_refund', ARRAY['uuid','numeric','text','date','boolean'], 'complete_refund exists');
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.refunds$$, '42501', NULL, 'Anon denied on refunds');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
