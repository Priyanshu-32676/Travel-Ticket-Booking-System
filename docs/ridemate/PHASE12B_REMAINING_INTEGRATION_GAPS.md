# Phase 12B.2 — Remaining Integration Gaps

1. **Backend Deployment**: `20261230164345_ridemate_foundation.sql`, `upload_ridemate_document`, and `get_ridemate_doc_signed_url` are not yet deployed to `fzrmbcinmqgiwwjirnax`.
2. **Mobile OTP**: SMS provider is not configured; `RideMateVerificationPage` displays an honest unavailable notice.
3. **Ride Matching (Phase 12C)**: Search panel on `/ridemate` shows a Coming Soon banner until Phase 12C.
4. **Admin & Vehicle UI Actions**: `suspendRideMember`, `reinstateRideMember`, and `getRideVerificationHistory` are wired in `rideVerificationService.js` but not yet surfaced as dedicated tabs/buttons in `AdminRideMatePage.jsx`.
5. **Regression Coverage**: 9 RideMate Vitest tests pass; additional interactive tests for `RideMateAddVehiclePage` 4-step submission and `AdminRideMatePage` drawer actions remain pending.
