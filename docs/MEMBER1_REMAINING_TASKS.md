# Member 1 Remaining Tasks

1. **Phase 6B Backend Implementation**:
   - `berth_preference` column and `create_booking` support.
   - `actual_ticket_cost` and admin-only ticket-wise revenue/profit reporting.
   - Per-admin UPI/QR (`admin_payment_profiles` or equivalent) + `primary_admin_id` / public `anon` agency info view.
2. **Phase 7 Testing**:
   - Execute pgTAP suites (`schema.test.sql`, `constraints.test.sql`, `phase3_auth_rls.test.sql`, `phase4_booking_quotation.test.sql`, `phase5_payment_receipts.test.sql`, `phase6_final.test.sql`) and multi-session concurrency tests.
