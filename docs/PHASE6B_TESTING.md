# Phase 6B Testing Guide (IMPLEMENTED — NOT YET DEPLOYED)

1. Verify `create_booking` with per-passenger `berth_preference`.
2. Verify `get_primary_admin_contact()` and `get_public_agency_info()` as `anon`.
3. Verify `update_my_payment_details` + `upload_admin_payment_qr` + `send_quotation` snapshot.
4. Verify `actual_ticket_cost` is hidden from `authenticated` customers on `public.tickets`.
5. Verify `get_admin_revenue_report` returns `total_paid - actual_ticket_cost` for admins only.
