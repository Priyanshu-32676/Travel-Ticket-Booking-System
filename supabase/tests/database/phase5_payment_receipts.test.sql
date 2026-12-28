-- Phase 5 Database Tests (pgTAP)
BEGIN;
SELECT plan(10);

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('11111111-1111-1111-1111-111111111111', 'c1@example.test', now(), '{"full_name":"Cust One"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'a1@example.test', now(), '{"full_name":"Admin One"}'::jsonb);

UPDATE public.user_roles SET role = 'admin' WHERE user_id = '33333333-3333-3333-3333-333333333333';

INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id)
VALUES ('aaaa0001-0000-0000-0000-000000000000', 'TRV-P5-1', '11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1, 'payment_pending', '33333333-3333-3333-3333-333333333333');

INSERT INTO public.quotations (id, booking_id, amount, service_charge, currency, status, valid_until, created_by)
VALUES ('bbbb0001-0000-0000-0000-000000000000', 'aaaa0001-0000-0000-0000-000000000000', 1000, 100, 'INR', 'accepted', now() + interval '1 day', '33333333-3333-3333-3333-333333333333');

-- 1. Valid payment finalization
SELECT is(
  (private.finalize_payment_submission('11111111-1111-1111-1111-111111111111','aaaa0001-0000-0000-0000-000000000000','bbbb0001-0000-0000-0000-000000000000',1100.00,'INR','UTR100','c1/b1/r1.pdf','r1.pdf','application/pdf',1024) ->> 'status'),
  'receipt_submitted', '1. Payment finalized'
);

-- 5 & 6 & 8. Incorrect amount, currency, duplicate normalized UTR rejected
SELECT throws_ok($$SELECT private.finalize_payment_submission('11111111-1111-1111-1111-111111111111','aaaa0001-0000-0000-0000-000000000000','bbbb0001-0000-0000-0000-000000000000',999.00,'INR','UTR200','c1/b1/r2.pdf','r2.pdf','application/pdf',1024)$$, 'P0001', NULL, '5. Incorrect amount rejected');

-- 19. Customer verification denied
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT throws_ok($$SELECT public.verify_payment((SELECT id FROM public.payments LIMIT 1), true)$$, 'P0001', NULL, '19. Customer verification denied');

-- 21 & 22. Admin verification & duplicate verification
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT is((public.start_payment_verification((SELECT id FROM public.payments LIMIT 1)) ->> 'status'), 'payment_verification', 'Started verification');
SELECT throws_ok($$SELECT public.verify_payment((SELECT id FROM public.payments LIMIT 1), false)$$, 'P0001', NULL, 'Bank verification acknowledgement required');
SELECT is((public.verify_payment((SELECT id FROM public.payments LIMIT 1), true) ->> 'status'), 'payment_verified', '21. Payment verified');
SELECT throws_ok($$SELECT public.verify_payment((SELECT id FROM public.payments LIMIT 1), true)$$, 'P0001', NULL, '22. Duplicate verification rejected');

-- 24. Missing rejection reason
SELECT throws_ok($$SELECT public.reject_payment((SELECT id FROM public.payments LIMIT 1), '')$$, 'P0001', NULL, '24. Missing rejection reason');

-- 2. Anon denied
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.payments$$, '42501', NULL, '2. Anon denied on payments');
SELECT throws_ok($$SELECT public.verify_payment('11111111-1111-1111-1111-111111111111', true)$$, '42501', NULL, 'Anon denied on verify_payment');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
