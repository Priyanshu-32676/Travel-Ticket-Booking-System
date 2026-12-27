# Security Audit Report — YatraSetu Travels

- **RLS**: Enabled on all 13+ application tables (`admin_payment_profiles` included); `REVOKE ALL` from `PUBLIC, anon`.
- **Ticket Cost Confidentiality**: `actual_ticket_cost` is excluded from customer `SELECT` grants on `public.tickets`.
- **Payment Integrity**: Normalized UTR uniqueness, partial unique index for 1 verified payment per booking, and immutable quotation collector snapshots.
- **Edge Functions**: All 6 Edge Functions enforce `verify_jwt: true`, `auth.getUser()`, `email_confirmed_at`, and `withCors`.
