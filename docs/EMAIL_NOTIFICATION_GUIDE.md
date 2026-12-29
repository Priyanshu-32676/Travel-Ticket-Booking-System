# Email Notification Guide

## Architecture
1. **Event Enqueueing (Database Triggers)**:
   - `private.trg_enqueue_status_email()` fires after `INSERT` on `public.booking_status_history` and enqueues `status_changed` events for key milestones (`quotation_sent`, `receipt_submitted`, `payment_verified`, `payment_rejected`, `booking_confirmed`, `refund_processing`, `refunded`, `cancelled`).
   - `private.trg_enqueue_ticket_email()` fires after `INSERT` on `public.tickets` and enqueues `ticket_uploaded` events.
2. **Outbox Table (`public.email_outbox`)**:
   - Stores `id`, `booking_id`, `recipient_email`, `event_type`, `payload`, `status` (`pending`, `sent`, `failed`), `attempts`, `next_attempt_at`, `last_error`, `created_at`, `sent_at`.
   - Indexed via `idx_email_outbox_pending` on `(status, next_attempt_at)` for `status = 'pending'`.
3. **Delivery (`process_email_outbox` Edge Function)**:
   - Requires `Authorization: Bearer <SERVICE_ROLE_KEY>`.
   - Renders HTML/text templates with `escapeHtml` sanitization.
   - Sends via Brevo REST API (`https://api.brevo.com/v3/smtp/email`).
   - Retries failed deliveries with exponential backoff up to max attempts.
