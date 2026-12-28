-- Issue #18 Database Tests (pgTAP)
BEGIN;
SELECT plan(7);

SELECT has_table('public', 'booking_feedback', 'booking_feedback table exists');
SELECT has_pk('public', 'booking_feedback', 'booking_feedback has PK');
SELECT is((SELECT rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'booking_feedback'), true, 'RLS enabled on booking_feedback');
SELECT has_function('public', 'submit_booking_feedback', ARRAY['uuid','numeric','text','boolean'], 'submit_booking_feedback RPC exists');
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_feedback_require_rating'), 'booking_feedback_require_rating constraint exists');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.booking_feedback$$, '42501', NULL, 'Anon denied on booking_feedback');
SELECT throws_ok($$SELECT public.submit_booking_feedback('11111111-1111-1111-1111-111111111111', 5, 'Great', false)$$, '42501', NULL, 'Anon denied on submit_booking_feedback');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
