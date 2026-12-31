-- The receipt and email workers use the server role, which has no read access to
-- these tables. Without it, receipt PDFs never finish and emails lose their details.
-- Column-level, read-only grants limited to what those two functions select.
-- Browser roles (anon, authenticated) are unchanged.

-- generate_payment_receipt and process_email_outbox
GRANT SELECT (id, booking_id, customer_id, status, gateway_provider, amount, currency,
  utr_number, created_at, verified_at, rejection_reason) ON public.payments TO service_role;

-- process_email_outbox
GRANT SELECT (id, payment_id, file_path, generation_state) ON public.payment_receipts TO service_role;
GRANT SELECT (agency_name, email, phone, address) ON public.agency_settings TO service_role;
GRANT SELECT (id, full_name) ON public.profiles TO service_role;
GRANT SELECT (id, booking_reference, travel_type, booking_type, train_number_or_name, train_class,
  boarding_station, source, destination, journey_date, passenger_count, status) ON public.bookings TO service_role;
GRANT SELECT (booking_id, ticket_number, file_path, file_name, uploaded_at) ON public.tickets TO service_role;
GRANT SELECT (booking_id, amount, service_charge, total_amount, currency, valid_until, created_at)
  ON public.quotations TO service_role;
GRANT SELECT (booking_id, amount_due, refund_amount, currency, reason, created_at, refund_date,
  refund_utr, locked_at) ON public.refunds TO service_role;
