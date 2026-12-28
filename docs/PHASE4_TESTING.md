# Phase 4 Manual & Integration Testing Guide

## 1. Prerequisites
- Hosted Supabase project: `fzrmbcinmqgiwwjirnax`
- `agency_settings` configured by owner/admin.
- Authenticated verified customer and admin test accounts.

## 2. Functional & Authorization Test Steps
1. **Customer Booking Creation**: Call `create_booking` with valid `travel_type`, `source`, `destination`, `journey_date`, and `passengers` array -> verify `bookings` (`request_submitted`), `passengers`, `booking_status_history`, and `audit_logs`.
2. **Admin Booking Review**: As admin, call `start_booking_review(booking_id)` -> verify `assigned_admin_id = auth.uid()` and `status = 'under_review'`.
3. **Quotation Creation & Sending**: As assigned admin, call `create_quotation` then `send_quotation` -> verify `quotation_sent`, `booking_status_history`, and customer `notifications`.
4. **Customer Acceptance / Rejection**: As customer owner, test `accept_quotation` (`payment_pending`) and `reject_quotation` (`quotation_rejected`). Verify expired quotations fail with `QUOTATION_EXPIRED`.
5. **Booking Cancellation**: Test `cancel_booking` before payment submission (`cancelled`); verify it fails after `receipt_submitted`.
6. **Concurrency**: Run two parallel sessions calling `start_booking_review` on the same `request_submitted` booking (only one succeeds), and parallel `accept_quotation` + `cancel_booking` (serialized by `FOR UPDATE`).
