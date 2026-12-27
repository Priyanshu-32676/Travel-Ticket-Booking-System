-- 20261227054501_indexes_and_constraints.sql
-- Indexes and partial unique constraints for Travel Agency Booking Management System

-- Bookings
CREATE INDEX idx_bookings_customer_status ON public.bookings (customer_id, status);
CREATE INDEX idx_bookings_status_created ON public.bookings (status, created_at DESC);
CREATE INDEX idx_bookings_assigned_admin ON public.bookings (assigned_admin_id) WHERE assigned_admin_id IS NOT NULL;
CREATE INDEX idx_bookings_journey_date ON public.bookings (journey_date);

-- Passengers
CREATE INDEX idx_passengers_booking_id ON public.passengers (booking_id);

-- Quotations
CREATE INDEX idx_quotations_booking_status ON public.quotations (booking_id, status);
CREATE INDEX idx_quotations_valid_until ON public.quotations (valid_until) WHERE status = 'sent';

-- Payments
CREATE INDEX idx_payments_booking_id ON public.payments (booking_id);
CREATE INDEX idx_payments_customer_id ON public.payments (customer_id);
CREATE INDEX idx_payments_verification_queue ON public.payments (status, created_at) WHERE status IN ('submitted', 'under_verification');
CREATE UNIQUE INDEX idx_payments_utr_normalized ON public.payments (UPPER(TRIM(utr_number)));
CREATE UNIQUE INDEX idx_payments_one_verified_per_booking ON public.payments (booking_id) WHERE status = 'verified';

-- Payment Receipts
CREATE INDEX idx_payment_receipts_payment_id ON public.payment_receipts (payment_id);

-- Tickets
CREATE INDEX idx_tickets_booking_id ON public.tickets (booking_id);

-- Booking Status History
CREATE INDEX idx_status_history_booking ON public.booking_status_history (booking_id, created_at);

-- Notifications
CREATE INDEX idx_notifications_user_unread ON public.notifications (user_id, is_read) WHERE is_read = false;

-- Audit Logs
CREATE INDEX idx_audit_logs_actor_created ON public.audit_logs (actor_id, created_at DESC);

-- Admin Invitations
CREATE INDEX idx_admin_invitations_email ON public.admin_invitations (email);
