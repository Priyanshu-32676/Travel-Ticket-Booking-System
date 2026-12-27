-- Phase 7A Database Tests (pgTAP)
BEGIN;
SELECT plan(3);

-- Verify get_admin_revenue_report exists and is restricted from anon
SELECT has_function('public', 'get_admin_revenue_report', ARRAY['date','date','uuid','text','integer','integer'], 'get_admin_revenue_report exists');
SELECT is(has_column_privilege('authenticated', 'public.tickets', 'actual_ticket_cost', 'SELECT'), false, 'actual_ticket_cost hidden from authenticated');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.get_admin_revenue_report()$$, '42501', NULL, 'Anon denied on get_admin_revenue_report');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
