# Production Readiness Checklist

- [x] All 10 SQL migrations deployed to `fzrmbcinmqgiwwjirnax`.
- [x] All 5 Phase 1–6B Edge Functions deployed and `ACTIVE` (`verify_jwt: true`).
- [ ] Deploy `replace_confirmed_ticket` Edge Function.
- [ ] Configure `agency_settings` and run `set_primary_admin.sql` in SQL Editor.
- [ ] Run `verify_phase7_readiness.sql` and complete end-to-end browser testing.
