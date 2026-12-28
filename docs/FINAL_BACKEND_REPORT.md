# Final Backend Report — YatraSetu Travels

- **Supabase Project**: `travel-ticket-booking-system` (`fzrmbcinmqgiwwjirnax`)
- **Branch**: `feature/supabase-backend`
- **Deployed Migrations**: 11 (`20261227054500` through `20261227110000`)
- **Active Edge Functions (6)**: `submit_payment`, `get_signed_download_url`, `upload_confirmed_ticket`, `upload_agency_asset`, `upload_admin_payment_qr`, `replace_confirmed_ticket` (all `verify_jwt: true`, `withCors`).
- **Private Storage Buckets (3)**: `payment-receipts` (10 MB), `confirmed-tickets` (20 MB), `agency-assets` (5 MB).
