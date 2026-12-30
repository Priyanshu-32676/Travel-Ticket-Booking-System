# Phase 12C.2 — Security Review
- RLS enabled on all 6 new tables; `PUBLIC` and `anon` privileges revoked.
- `SECURITY DEFINER` RPCs use `SET search_path = ''` and verify `auth.uid()` and vehicle ownership.
- Production feature flags remain `false`.
