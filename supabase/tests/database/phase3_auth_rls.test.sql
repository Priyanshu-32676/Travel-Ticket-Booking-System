-- Phase 3 Security Tests (pgTAP)
BEGIN;
SELECT plan(14);

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('11111111-1111-1111-1111-111111111111', 'c1@example.test', now(), '{"full_name":"Cust One","role":"admin"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'c2@example.test', now(), '{"full_name":"Cust Two"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'a1@example.test', now(), '{"full_name":"Admin One"}'::jsonb),
  ('33333333-3333-3333-3333-333333333334', 'a2@example.test', now(), '{"full_name":"Admin Two"}'::jsonb),
  ('44444444-4444-4444-4444-444444444444', 'unverified@example.test', NULL, '{"full_name":"Unverified"}'::jsonb);

UPDATE public.user_roles SET role = 'admin' WHERE user_id IN ('33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333334');

INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id) VALUES
  ('aaaa0001-0000-0000-0000-000000000000', 'TRV-U1', '11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1, 'request_submitted', NULL),
  ('aaaa0002-0000-0000-0000-000000000000', 'TRV-A2', '22222222-2222-2222-2222-222222222222', 'Train', 'DEL', 'BLR', '2027-01-12', 1, 'under_review', '33333333-3333-3333-3333-333333333334');

INSERT INTO public.tickets (booking_id, ticket_number, file_path, file_name, uploaded_by) VALUES
  ('aaaa0001-0000-0000-0000-000000000000', 'TKT-1', 'c1/b1/t.pdf', 't.pdf', '33333333-3333-3333-3333-333333333333');

-- Trigger & forged metadata
SELECT is((SELECT full_name FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111'), 'Cust One', 'Profile auto-created');
SELECT is((SELECT role FROM public.user_roles WHERE user_id = '11111111-1111-1111-1111-111111111111'), 'customer', 'Forged admin metadata ignored');

-- Anon denied
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.profiles$$, '42501', NULL, 'Anon denied on profiles');

-- Customer A isolation & unconfirmed ticket denial
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT is((SELECT count(*)::int FROM public.profiles), 1, 'Customer sees only own profile');
SELECT is((SELECT count(*)::int FROM public.tickets), 0, 'Customer cannot read unconfirmed ticket metadata');
SELECT throws_ok($$UPDATE public.profiles SET id = '22222222-2222-2222-2222-222222222222' WHERE id = '11111111-1111-1111-1111-111111111111'$$, '42501', NULL, 'Customer cannot update protected id');
SELECT throws_ok($$INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin')$$, '42501', NULL, 'Role insert denied');
SELECT throws_ok($$UPDATE public.user_roles SET role = 'admin' WHERE user_id = '11111111-1111-1111-1111-111111111111'$$, '42501', NULL, 'Role update denied');
SELECT throws_ok($$SELECT * FROM public.audit_logs$$, '42501', NULL, 'Customer denied on audit_logs');
SELECT throws_ok($$SELECT * FROM public.admin_invitations$$, '42501', NULL, 'Customer denied on admin_invitations');

-- Admin A sees unassigned request_submitted, NOT Admin B assigned booking
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT is((SELECT count(*)::int FROM public.bookings WHERE id = 'aaaa0001-0000-0000-0000-000000000000'), 1, 'Admin A sees unassigned request_submitted');
SELECT is((SELECT count(*)::int FROM public.bookings WHERE id = 'aaaa0002-0000-0000-0000-000000000000'), 0, 'Admin A cannot see Admin B assigned booking');
SELECT is((SELECT count(*)::int FROM public.notifications WHERE user_id = '11111111-1111-1111-1111-111111111111'), 0, 'Admin cannot read customer notifications');

-- Unverified user blocked
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
SELECT is((SELECT count(*)::int FROM public.agency_settings), 0, 'Unverified user blocked');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
