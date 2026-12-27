BEGIN;
SELECT plan(3);

-- 20. Anonymous access denied
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT * FROM public.bookings$$,
  '42501', NULL, 'Anonymous SELECT on bookings denied'
);

-- 21. Authenticated direct protected writes denied
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin')$$,
  '42501', NULL, 'Authenticated direct INSERT on user_roles denied'
);
SELECT throws_ok(
  $$INSERT INTO public.audit_logs (action, table_name) VALUES ('hack', 'bookings')$$,
  '42501', NULL, 'Authenticated direct INSERT on audit_logs denied'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
