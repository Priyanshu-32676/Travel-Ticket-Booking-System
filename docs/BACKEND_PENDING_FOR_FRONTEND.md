# Backend Pending for Frontend (Member 1)

## 1. Phase 5 Remaining Verification
- Execute `supabase/scripts/verify_phase5.sql` in Supabase SQL Editor.
- Run end-to-end `submit_payment` and `get_signed_download_url` tests with real authenticated sessions.

## 2. Phase 6 Backend Requirements
- `start_booking_processing(p_booking_id)`
- `upload_confirmed_ticket` Edge Function + `confirmed-tickets` private bucket (20 MB max)
- `confirm_booking(p_booking_id)`
- `update_agency_settings(...)` + `agency-assets` private bucket
- `mark_notification_read(p_notification_id)`
- `invite_admin` and `accept_admin_invitation` Edge Functions

## 3. Phase 7 Testing
- Execute pgTAP suites (`schema.test.sql`, `constraints.test.sql`, `phase3_auth_rls.test.sql`, `phase4_booking_quotation.test.sql`, `phase5_payment_receipts.test.sql`) and multi-session concurrency tests.
