# Phase 12B.1 — Security Review

- RLS enabled on all 8 RideMate tables; `PUBLIC` and `anon` privileges revoked.
- `ridemate-docs` bucket is private (`public = false`, 5 MB limit); signed URLs expire in 60 seconds.
- `SECURITY DEFINER` RPCs use `SET search_path = ''`, explicit `auth.uid()` / `private.is_admin()` checks, and prevent self-verification.
- **External Dependency**: Mobile OTP SMS provider is not configured; `phone_verified_at` remains `NULL` until integrated.
