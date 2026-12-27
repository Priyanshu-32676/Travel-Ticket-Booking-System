BEGIN;
SELECT plan(13);

-- Synthetic test fixtures
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'cust1@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'cust2@example.test'),
  ('33333333-3333-3333-3333-333333333333', 'admin1@example.test');

INSERT INTO public.profiles (id, full_name) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Test Customer 1'),
  ('22222222-2222-2222-2222-222222222222', 'Test Customer 2'),
  ('33333333-3333-3333-3333-333333333333', 'Test Admin 1');

-- 7. Invalid role rejected
SELECT throws_ok(
  $$INSERT INTO public.user_roles (user_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'superadmin')$$,
  '23514', NULL, 'Invalid role rejected'
);

-- 8. Invalid travel_type rejected
SELECT throws_ok(
  $$INSERT INTO public.bookings (customer_id, travel_type, source, destination, journey_date, passenger_count)
    VALUES ('11111111-1111-1111-1111-111111111111', 'Cruise', 'DEL', 'BOM', '2027-01-10', 1)$$,
  '23514', NULL, 'Invalid travel_type rejected'
);

-- 9. Invalid booking status rejected
SELECT throws_ok(
  $$INSERT INTO public.bookings (customer_id, travel_type, source, destination, journey_date, passenger_count, status)
    VALUES ('11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1, 'pending')$$,
  '23514', NULL, 'Invalid booking status rejected'
);

-- 11. Invalid return_date rejected
SELECT throws_ok(
  $$INSERT INTO public.bookings (customer_id, travel_type, source, destination, journey_date, return_date, passenger_count)
    VALUES ('11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', '2027-01-05', 1)$$,
  '23514', NULL, 'Invalid return_date rejected'
);

-- Valid booking fixture
INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'TRV-TEST-001', '11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1);

-- 13. Duplicate booking_reference rejected
SELECT throws_ok(
  $$INSERT INTO public.bookings (booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count)
    VALUES ('TRV-TEST-001', '11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1)$$,
  '23505', NULL, 'Duplicate booking_reference rejected'
);

-- 12. Negative passenger age rejected
SELECT throws_ok(
  $$INSERT INTO public.passengers (booking_id, full_name, age, gender, passenger_type)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Baby', -1, 'male', 'infant')$$,
  '23514', NULL, 'Negative passenger age rejected'
);

-- 10. Invalid monetary amount rejected
SELECT throws_ok(
  $$INSERT INTO public.quotations (booking_id, amount, service_charge, valid_until, created_by)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0, 100, now() + interval '1 day', '33333333-3333-3333-3333-333333333333')$$,
  '23514', NULL, 'Zero quotation amount rejected'
);

-- 18. Generated quotation total_amount is correct
INSERT INTO public.quotations (id, booking_id, amount, service_charge, valid_until, created_by)
VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 5000.00, 250.50, now() + interval '1 day', '33333333-3333-3333-3333-333333333333');

SELECT is(
  (SELECT total_amount FROM public.quotations WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  5250.50::numeric(12,2),
  'Generated quotation total_amount equals amount + service_charge'
);

-- 17. Incorrect customer association on payment rejected
SELECT throws_ok(
  $$INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, utr_number)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 5250.50, 'UTR123456')$$,
  '23503', NULL, 'Incorrect customer association on payment rejected'
);

-- 16. Incorrect quotation association on payment rejected
SELECT throws_ok(
  $$INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, utr_number)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '99999999-9999-9999-9999-999999999999', '11111111-1111-1111-1111-111111111111', 5250.50, 'UTR123456')$$,
  '23503', NULL, 'Incorrect quotation association on payment rejected'
);

-- Valid verified payment
INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, utr_number, status)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 5250.50, 'utr123456', 'verified');

-- 14. Duplicate normalized UTR rejected
SELECT throws_ok(
  $$INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, utr_number, status)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 5250.50, '  UTR123456 ', 'submitted')$$,
  '23505', NULL, 'Duplicate normalized UTR rejected'
);

-- 15. Multiple verified payments for same booking rejected
SELECT throws_ok(
  $$INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, utr_number, status)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111', 5250.50, 'UTR999999', 'verified')$$,
  '23505', NULL, 'Multiple verified payments for one booking rejected'
);

-- 19. Automatic updated_at trigger works
UPDATE public.profiles SET full_name = 'Updated Customer 1' WHERE id = '11111111-1111-1111-1111-111111111111';
SELECT ok(
  (SELECT updated_at >= created_at FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111'),
  'updated_at trigger maintained'
);

SELECT * FROM finish();
ROLLBACK;
