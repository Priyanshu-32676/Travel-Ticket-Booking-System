# Phase 10 Integration Guide

## Overview
Phase 10 introduces two major improvements to **YatraSetu Travels**:
1. **Phase 10A/10B — Direct Quotation Payment**: Customers can submit their UPI payment (UTR + receipt) directly when a booking is in `quotation_sent` status, without a separate mandatory "Accept Quotation" step.
2. **Phase 10C — Automated Transactional Email Notifications**: Status transitions and ticket uploads enqueue events into `public.email_outbox`, which are processed asynchronously by the `process_email_outbox` Edge Function via Brevo (`/v3/smtp/email`).

## Database Changes
- Migration: `supabase/migrations/20261231090000_direct_payment_and_email_outbox.sql`
- New table: `public.email_outbox` (RLS enabled, all client privileges revoked)
- Updated RPC: `private.finalize_payment_submission` (accepts `quotation_sent`, `payment_pending`, `payment_rejected` and atomically accepts `sent` quotations)
- New triggers: `trg_enqueue_status_email` on `public.booking_status_history` and `trg_enqueue_ticket_email` on `public.tickets`

## Edge Functions
- `supabase/functions/process_email_outbox/index.ts`: Processes pending rows in `public.email_outbox` with exponential backoff, authenticated via `service_role` Bearer token.
