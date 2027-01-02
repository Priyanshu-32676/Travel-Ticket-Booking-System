# Phase 13D.2 — Bug Fixes

1. **Tatkal Booking Type Transfer**: `NewBookingPage.jsx` now initializes `journey.bookingType` from `navState.serviceType === 'train' && navState.bookingType === 'tatkal' ? 'tatkal' : 'normal'`.
2. **Passenger Count Transfer**: `NewBookingPage.jsx` initializes `passengers` with `Array.from({ length: initialCount }, () => ({ ...EMPTY_PASSENGER }))` clamped to `maxTatkalPassengers` / `9`.
3. **Payment QR Code Loading**: `bookingService.js` now loads `collectorQrUrl` for eligible `quotation_sent` bookings (when `status === 'sent'` and not expired) in addition to `payment_pending` and `payment_rejected`.
4. **Dashboard Payment Counts**: `bookingService.js` now includes `quotation_sent` in `pendingPayments`.
5. **IST Date Utilities**: Added `src/utils/istDate.js` (`getTodayIST`, `isPastDateIST`) using `Asia/Kolkata` in `HomePage.jsx` and `NewBookingPage.jsx`.
6. **VerifyEmail Direct Access**: `VerifyEmailPage.jsx` now shows neutral guidance when accessed directly without registration context.
7. **AdminPolicyManager Verification**: `AdminPolicyManager.jsx` now uses `.select(...).maybeSingle()` after `.update(...)` and treats zero affected rows as an error.
8. **GitHub Actions CI**: Added `.github/workflows/ci.yml` for `lint`, `test`, and `build`.
