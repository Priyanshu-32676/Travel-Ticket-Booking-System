# Phase 6B Changelog (IMPLEMENTED — NOT YET DEPLOYED)

- Added `passengers.berth_preference`, `user_roles.is_primary_admin`, `admin_payment_profiles`, `quotations.collector_*` snapshot columns, `tickets.actual_ticket_cost`.
- Added `20261227100100_phase6b_equal_admin_rls.sql` for equal admin operational read scope.
- Added `upload_admin_payment_qr` Edge Function; extended `upload_confirmed_ticket` (`actual_ticket_cost`) and `get_signed_download_url` (`quotation_id`).
