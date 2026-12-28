# Frontend Tasks for Member 2

## P0 — Critical Blockers
- [ ] **P0-1**: Verify `submit_payment` multipart fields (`booking_id`, `quotation_id`, `amount`, `currency`, `utr_number`, `file`) and `get_signed_download_url` (`{ receipt_id }`) against deployed Phase 5 Edge Functions.
- [ ] **P0-2**: Remove or gate direct `audit_logs` query in `frontend/src/services/adminService.js:711` (denied by RLS; use a Phase 6 admin RPC if needed).

## P1 — Required Core Functionality
- [ ] **P1-1**: Update `AdminCustomersPage` (`adminService.js:305`) to derive customers from authorized `bookings` + `profiles` rather than querying `user_roles` globally.
- [ ] **P1-2**: Wire Phase 6 ticket upload/confirmation (`upload_confirmed_ticket`, `confirm_booking`, `start_booking_processing`) and `update_agency_settings` once Member 1 deploys Phase 6.

## P2 — Integration & UX Improvements
- [ ] **P2-1**: Add ESLint (`npm run lint`) and unit/integration test scripts to `frontend/package.json`.
- [ ] **P2-2**: Code-split large Vite bundle chunks (`dist/assets/index-*.js` is `625.61 kB`).
