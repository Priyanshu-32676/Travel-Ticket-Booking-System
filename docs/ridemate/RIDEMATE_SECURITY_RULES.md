# YatraSetu RideMate — Security & Privacy Rules

## 1. Authentication & Authorization
- Reuse Supabase Auth (`auth.uid()`, confirmed email, confirmed phone where required).
- `SET search_path = ''` on all `SECURITY DEFINER` RPCs; `REVOKE ALL` from `PUBLIC, anon, authenticated` on private helpers.
- Admins must pass `private.is_admin()` to review verifications or incidents.

## 2. PII & Document Protection
- **Never publicly expose**: phone numbers, email addresses, residential addresses, DL/RC/insurance numbers, emergency contacts, or precise live coordinates.
- Verification documents live in private bucket `ridemate-docs` with 60-second signed URLs.
- Participant chat (`ride_messages`) is restricted via RLS to confirmed `ride_participants` of that ride.
