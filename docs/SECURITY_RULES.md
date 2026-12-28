# Security & Row-Level Security (RLS) Rules

## 1. Authentication & Role Model
- **Roles**: `customer` and `admin` in `public.user_roles` (`user_id` is `UNIQUE`).
- **Public Registration**: Signup trigger always inserts `customer` into `public.user_roles`.
- **No Role Escalation**: Customers have zero `INSERT`/`UPDATE`/`DELETE` privileges on `public.user_roles`.
- **First Admin**: Provisioned strictly through a trusted owner-controlled operation.
- **Additional Admins**: Require `public.admin_invitations` with single-use `token_hash`, 24-hour `expires_at` *(proposed default)*, and server-side validation.

## 2. RLS & Least-Privilege Principles
- **RLS Enabled**: Enabled on all 13 tables.
- **`SECURITY DEFINER` Discipline**: Used only when necessary with `SET search_path = ''` and fully qualified object names (`public.bookings`, etc.).
- **Revoked Public Grants**: `REVOKE ALL ON FUNCTION ... FROM PUBLIC;` with explicit `GRANT EXECUTE` to `authenticated` only.
- **Protected Fields**: Customers cannot directly `UPDATE` `bookings.status`, `bookings.assigned_admin_id`, `quotations.status`, `payments.status`, `payments.verified_by`, or `tickets`.

## 3. Table-Level RLS Policies

| Table | `anon` | `customer` (`authenticated`) | `admin` (`authenticated`) |
| :--- | :--- | :--- | :--- |
| `profiles` | None | `SELECT` / `UPDATE` own row | `SELECT` all; `UPDATE` own |
| `user_roles` | None | `SELECT` own row only | `SELECT` all |
| `agency_settings` | None | `SELECT` | `SELECT`, `UPDATE` |
| `bookings` | None | `SELECT` own; `INSERT` via RPC | `SELECT` all; `UPDATE` via RPC |
| `passengers` | None | `SELECT` own booking's rows | `SELECT` all |
| `quotations` | None | `SELECT` own booking's rows | `SELECT`, `INSERT`, `UPDATE` |
| `payments` | None | `SELECT` own | `SELECT` all |
| `payment_receipts` | None | `SELECT` own | `SELECT` all |
| `tickets` | None | `SELECT` own booking's rows | `SELECT`, `INSERT` via Edge Function |
| `booking_status_history` | None | `SELECT` own booking's history | `SELECT` all |
| `notifications` | None | `SELECT`, `UPDATE` (`is_read`) own | `SELECT`, `UPDATE` (`is_read`) own |
| `audit_logs` | None | None | `SELECT` all (append-only via RPC) |
| `admin_invitations` | None | None | `SELECT`, `INSERT` via Edge Function |

## 4. Storage Architecture & Security (3 Private Buckets)
All three buckets are **private** (`public = false`). Signed download URLs are valid for **60 seconds** *(proposed default)*.

1. **`payment-receipts`** (Max 10 MB; `image/jpeg`, `image/png`, `image/webp`, `application/pdf`)
2. **`confirmed-tickets`** (Max 20 MB; `application/pdf`, `image/jpeg`, `image/png`, `image/webp`)
3. **`agency-assets`** (Private; admin-managed logo and UPI QR)

### 4.1 Server-Side Upload Validation (No Blind Trust)
- SQL RPCs **never** blindly trust client-provided `file_path`, `mime_type`, or `file_size`.
- Path-prefix checks alone are insufficient. Trusted Supabase Edge Functions (`submit_payment_with_receipt`, `upload_confirmed_ticket`) inspect the uploaded object directly in Supabase Storage (verifying existence, actual byte size, and MIME/magic-byte signature) before calling the internal database finalization.
- **Orphaned Upload Cleanup**: If validation or database insertion fails, the Edge Function immediately deletes the uploaded storage object. A scheduled cleanup job removes unreferenced objects older than 24 hours.

## 5. Transaction Locking & Concurrency
- State-changing RPCs acquire `SELECT ... FROM public.bookings WHERE id = p_booking_id FOR UPDATE` before validating `status` and applying updates.
- Prevents race conditions between concurrent `cancel_booking`, `submit_payment`, and `verify_payment` calls.

## 6. Security Test Plan
1. **Cross-Customer Access**: Customer A attempts to `SELECT` or request signed URLs for Customer B's bookings, receipts, or tickets -> denied.
2. **Role Escalation**: Customer attempts `INSERT`/`UPDATE` on `user_roles` or `agency_settings` -> denied by RLS.
3. **Duplicate UTR**: Submitting a normalized `utr_number` already in `payments` -> fails with `DUPLICATE_UTR`.
4. **Multiple Verified Payments**: Attempting to verify a second payment for the same booking -> blocked by partial unique index.
5. **Expired Quotation**: Calling `accept_quotation` when `valid_until <= now()` -> fails with `QUOTATION_EXPIRED`.
6. **Invalid Transitions**: Attempting `confirm_booking` from `payment_pending` or `cancel_booking` from `receipt_submitted` -> fails with `INVALID_STATUS_TRANSITION`.
7. **Concurrent Updates**: Simultaneous `verify_payment` or `accept_quotation` calls -> serialized by `FOR UPDATE`; second call fails cleanly.
8. **Auto-Verification Prevention**: Uploading to `payment-receipts` without admin `verify_payment` -> `payments.status` remains `submitted`.
