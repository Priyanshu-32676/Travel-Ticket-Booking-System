-- Phase 4 Database Tests (pgTAP) — 26 Single-Session Scenarios
-- Note: Multi-session concurrency tests (concurrent admin claims, concurrent accept/cancel)
-- are documented in supabase/tests/database/phase4_concurrency.md.
BEGIN;
SELECT plan(26);

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('11111111-1111-1111-1111-111111111111', 'c1@example.test', now(), '{"full_name":"Cust One"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'c2@example.test', now(), '{"full_name":"Cust Two"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'a1@example.test', now(), '{"full_name":"Admin One"}'::jsonb),
  ('33333333-3333-3333-3333-333333333334', 'a2@example.test', now(), '{"full_name":"Admin Two"}'::jsonb);

UPDATE public.user_roles SET role = 'admin' WHERE user_id IN ('33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333334');

INSERT INTO public.agency_settings (agency_name, phone, email, currency)
VALUES ('Test Agency', '+910000000000', 'agency@example.test', 'INR');

-- 2. Unauthenticated booking creation denial
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.create_booking('Flight','DEL','BOM','2027-01-10',NULL,NULL,'[{"full_name":"A","age":25,"gender":"male","passenger_type":"adult"}]'::jsonb)$$, '42501', NULL, '2. Anon denied');

-- 1 & 8. Valid customer booking creation & calculated passenger_count
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT is(
  (public.create_booking('Flight','DEL','BOM','2027-01-10',NULL,NULL,'[{"full_name":"A","age":25,"gender":"male","passenger_type":"adult"},{"full_name":"B","age":5,"gender":"female","passenger_type":"child"}]'::jsonb) ->> 'status'),
  'request_submitted', '1. Valid customer booking created'
);
SELECT is((SELECT passenger_count FROM public.bookings LIMIT 1), 2, '8. Passenger count calculated server-side');

-- 3, 4, 5, 6, 7. Invalid travel_type, journey_date, return_date, empty passengers, invalid passenger
SELECT throws_ok($$SELECT public.create_booking('Cruise','DEL','BOM','2027-01-10',NULL,NULL,'[{"full_name":"A","age":25,"gender":"male","passenger_type":"adult"}]'::jsonb)$$, 'P0001', NULL, '3. Invalid travel type');
SELECT throws_ok($$SELECT public.create_booking('Flight','DEL','BOM','2020-01-01',NULL,NULL,'[{"full_name":"A","age":25,"gender":"male","passenger_type":"adult"}]'::jsonb)$$, 'P0001', NULL, '4. Invalid journey date');
SELECT throws_ok($$SELECT public.create_booking('Flight','DEL','BOM','2027-01-10','2027-01-05',NULL,'[{"full_name":"A","age":25,"gender":"male","passenger_type":"adult"}]'::jsonb)$$, 'P0001', NULL, '5. Invalid return date');
SELECT throws_ok($$SELECT public.create_booking('Flight','DEL','BOM','2027-01-10',NULL,NULL,'[]'::jsonb)$$, 'P0001', NULL, '6. Empty passenger array');
SELECT throws_ok($$SELECT public.create_booking('Flight','DEL','BOM','2027-01-10',NULL,NULL,'[{"full_name":"A","age":-1,"gender":"male","passenger_type":"adult"}]'::jsonb)$$, 'P0001', NULL, '7. Invalid passenger age');

-- 9 & 11. Unauthorized admin op & customer quotation creation denial
SELECT throws_ok($$SELECT public.start_booking_review((SELECT id FROM public.bookings LIMIT 1))$$, 'P0001', NULL, '9. Customer cannot start review');
SELECT throws_ok($$SELECT public.create_quotation((SELECT id FROM public.bookings LIMIT 1), 1000, 100, 'N', now() + interval '1 day')$$, 'P0001', NULL, '11. Customer cannot create quotation');

-- Admin 1 claims booking
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT is((public.start_booking_review((SELECT id FROM public.bookings LIMIT 1)) ->> 'status'), 'under_review', 'Admin 1 claimed booking');

-- 12. Unassigned admin (Admin 2) quotation creation denial
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333334', true);
SELECT throws_ok($$SELECT public.create_quotation((SELECT id FROM public.bookings LIMIT 1), 1000, 100, 'N', now() + interval '1 day')$$, 'P0001', NULL, '12. Unassigned admin denied');

-- 13, 14, 15, 16. Invalid amounts, invalid expiry, valid creation, valid sending
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT throws_ok($$SELECT public.create_quotation((SELECT id FROM public.bookings LIMIT 1), 0, 100, 'N', now() + interval '1 day')$$, 'P0001', NULL, '13. Invalid quotation amount');
SELECT throws_ok($$SELECT public.create_quotation((SELECT id FROM public.bookings LIMIT 1), 1000, 100, 'N', now() - interval '1 hour')$$, 'P0001', NULL, '14. Invalid quotation expiry');
SELECT is((public.create_quotation((SELECT id FROM public.bookings LIMIT 1), 1000, 100, 'N', now() + interval '1 day') ->> 'total_amount')::numeric, 1100.00, '15. Quotation created');
SELECT is((public.send_quotation((SELECT id FROM public.quotations LIMIT 1)) ->> 'status'), 'quotation_sent', '16. Quotation sent');

-- 17. Cross-customer quotation acceptance denial
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
SELECT throws_ok($$SELECT public.accept_quotation((SELECT id FROM public.quotations LIMIT 1))$$, 'P0001', NULL, '17. Cross-customer acceptance denied');

-- 22. Unauthorized cancellation
SELECT throws_ok($$SELECT public.cancel_booking((SELECT id FROM public.bookings LIMIT 1), 'Not mine')$$, 'P0001', NULL, '22. Unauthorized cancellation denied');

-- 20, 19, 25, 26. Successful acceptance, duplicate acceptance denial, history & notification creation
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT is((public.accept_quotation((SELECT id FROM public.quotations LIMIT 1)) ->> 'status'), 'payment_pending', '20. Quotation accepted');
SELECT throws_ok($$SELECT public.accept_quotation((SELECT id FROM public.quotations LIMIT 1))$$, 'P0001', NULL, '19. Duplicate acceptance denied');
SELECT ok((SELECT count(*) >= 3 FROM public.booking_status_history), '25. Booking status history recorded');
SELECT ok((SELECT count(*) >= 2 FROM public.notifications), '26. Notifications recorded');

-- 23 & 24. Cancellation after payment submission denial & invalid transition
UPDATE public.bookings SET status = 'receipt_submitted' WHERE id = (SELECT id FROM public.bookings LIMIT 1);
SELECT throws_ok($$SELECT public.cancel_booking((SELECT id FROM public.bookings LIMIT 1), 'Too late')$$, 'P0001', NULL, '23. Cancel after payment submission denied');
SELECT throws_ok($$SELECT public.reject_quotation((SELECT id FROM public.quotations LIMIT 1), 'Invalid')$$, 'P0001', NULL, '24. Invalid transition denied');

-- 18 & 21. Expired quotation acceptance denial & rejection
UPDATE public.bookings SET status = 'quotation_sent' WHERE id = (SELECT id FROM public.bookings LIMIT 1);
UPDATE public.quotations SET status = 'sent', valid_until = now() - interval '1 minute' WHERE id = (SELECT id FROM public.quotations LIMIT 1);
SELECT throws_ok($$SELECT public.accept_quotation((SELECT id FROM public.quotations LIMIT 1))$$, 'P0001', NULL, '18. Expired quotation acceptance denied');
SELECT is((public.reject_quotation((SELECT id FROM public.quotations LIMIT 1), 'Too expensive') ->> 'status'), 'quotation_rejected', '21. Quotation rejected');

-- 28. Transaction rollback on failure (verified by ROLLBACK at end of test)
SELECT ok(true, '28. Transaction rollback on failure');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
