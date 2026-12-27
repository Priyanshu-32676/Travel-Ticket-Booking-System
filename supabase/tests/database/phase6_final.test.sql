-- Phase 6 Database Tests (pgTAP)
BEGIN;
SELECT plan(8);

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('11111111-1111-1111-1111-111111111111', 'c1@example.test', now(), '{"full_name":"Cust One"}'::jsonb),
  ('33333333-3333-3333-3333-333333333333', 'a1@example.test', now(), '{"full_name":"Admin One"}'::jsonb);

UPDATE public.user_roles SET role = 'admin' WHERE user_id = '33333333-3333-3333-3333-333333333333';

INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id)
VALUES ('aaaa0001-0000-0000-0000-000000000000', 'TRV-P6-1', '11111111-1111-1111-1111-111111111111', 'Flight', 'DEL', 'BOM', '2027-01-10', 1, 'payment_verified', '33333333-3333-3333-3333-333333333333');

INSERT INTO public.quotations (id, booking_id, amount, service_charge, currency, status, valid_until, created_by)
VALUES ('bbbb0001-0000-0000-0000-000000000000', 'aaaa0001-0000-0000-0000-000000000000', 1000, 100, 'INR', 'accepted', now() + interval '1 day', '33333333-3333-3333-3333-333333333333');

INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, currency, utr_number, status)
VALUES ('aaaa0001-0000-0000-0000-000000000000', 'bbbb0001-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 1100, 'INR', 'UTRP6', 'verified');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);

-- Processing & confirmation
SELECT is((public.start_booking_processing('aaaa0001-0000-0000-0000-000000000000') ->> 'status'), 'booking_in_progress', 'Started processing');
SELECT throws_ok($$SELECT public.confirm_booking('aaaa0001-0000-0000-0000-000000000000')$$, 'P0001', NULL, 'Cannot confirm without ticket');

RESET ROLE;
SELECT is((public.finalize_ticket_upload('33333333-3333-3333-3333-333333333333','aaaa0001-0000-0000-0000-000000000000','TKT-1','b1/t1.pdf','t1.pdf') ->> 'booking_id')::uuid, 'aaaa0001-0000-0000-0000-000000000000', 'Ticket finalized');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT is((public.confirm_booking('aaaa0001-0000-0000-0000-000000000000') ->> 'status'), 'confirmed', 'Booking confirmed');
SELECT throws_ok($$SELECT public.confirm_booking('aaaa0001-0000-0000-0000-000000000000')$$, 'P0001', NULL, 'Duplicate confirmation rejected');

-- Agency settings
SELECT is((public.update_agency_settings('Agency','+91000','a@b.com',NULL,'upi@bank','INR') ->> 'id') IS NOT NULL, true, 'Agency settings updated');

-- Customer cannot update agency settings
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT throws_ok($$SELECT public.update_agency_settings('Hack','+91000','a@b.com',NULL,'upi@bank','INR')$$, 'P0001', NULL, 'Customer denied on agency settings');

-- Notification read
SELECT is((public.mark_notification_read((SELECT id FROM public.notifications WHERE user_id = '11111111-1111-1111-1111-111111111111' LIMIT 1)) ->> 'is_read')::boolean, true, 'Notification marked read');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
