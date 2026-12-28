-- Phase 6B Database Tests (pgTAP)
BEGIN;
SELECT plan(6);

-- 1. Ticket cost column-level confidentiality
SELECT is(has_column_privilege('authenticated', 'public.tickets', 'actual_ticket_cost', 'SELECT'), false, 'authenticated cannot SELECT actual_ticket_cost');
SELECT is(has_column_privilege('authenticated', 'public.tickets', 'ticket_number', 'SELECT'), true, 'authenticated can SELECT ticket_number');

-- 2. Primary admin unique index exists
SELECT has_index('public', 'user_roles', 'idx_user_roles_one_primary_admin', 'Primary admin partial unique index exists');

-- 3. Anonymous financial report denial
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.get_admin_revenue_report()$$, '42501', NULL, 'Anon denied on get_admin_revenue_report');
SELECT lives_ok($$SELECT public.get_primary_admin_contact()$$, 'Anon can call get_primary_admin_contact');
SELECT lives_ok($$SELECT public.get_public_agency_info()$$, 'Anon can call get_public_agency_info');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
