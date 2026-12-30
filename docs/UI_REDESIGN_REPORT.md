# YatraSetu Travels UI redesign

## Scope

Changes were made locally on `feature/frontend`. Existing uncommitted changes were preserved. No push, merge or deployment was performed. This report lists the files changed for the UI task, including files that already had local changes.

## Experience

- The public navigation opens Live Train Status in a new tab using `noopener noreferrer`. The landing page has no embedded live tracker. The standalone route is `/live-train-status` and the existing Netlify SPA fallback supports direct access and refresh.
- The tracker supports number/name search, date selection, recent searches, manual refresh, cached-data warnings and a station timeline. A linked journey can open with `?number=12345&date=2027-01-07`. The timeline uses reported station information and labels calculated times as estimates. It does not invent a train position.
- The customer dashboard emphasizes upcoming journeys, requests, payments and tickets. Train bookings with a recognizable number link to the tracker. Booking details emphasize the route and quote, with secondary journey information expandable.
- Customer and admin history remain separate. Receipt history has its own view, and admin payment transactions use a table. Existing receipt viewing and downloading remain available.
- Admin action items precede announcements and monitoring. The existing automated Razorpay verification and receipt-generation workflow remains in place.
- Shared styles improve focus visibility, form spacing, button contrast, reduced-motion behavior and responsive layouts. The landing hero is served as an optimized WebP.

## Input preservation

No booking input fields, names, validation rules, submission payloads or database mappings were changed for this UI task. Existing form components were reused.

## Integration and limitations

The public tracker uses the existing `railradar_public` Supabase Edge Function and its existing Redis caching and quota controls. Availability depends on deployed functions, provider coverage, configuration and remaining quota. A refresh may return cached data. No new provider endpoints or credentials were added.

The payment UI continues to use existing server-side verification and digital receipt generation. Actual payment capture, receipt delivery and live provider responses require configured services and were not performed during this UI review.

## Files

### Modified for this task

- `src/components/layout/PublicLayout.jsx`
- `src/components/train/LiveTrainStatus.jsx`
- `src/components/history/HistoryBrowser.jsx`
- `src/components/payment/PaymentHistory.jsx`
- `src/pages/public/HomePage.jsx`
- `src/pages/customer/CustomerDashboardPage.jsx`
- `src/pages/customer/BookingDetailsPage.jsx`
- `src/pages/admin/AdminDashboardPage.jsx`
- `src/routes/AppRoutes.jsx`
- `src/services/bookingService.js`
- `src/services/historyService.js`
- `src/utils/formatters.js`
- `src/index.css`
- `src/test/liveTrainStatus.test.jsx`

### New for this task

- `src/pages/public/AboutPage.jsx`
- `src/pages/public/LiveTrainStatusPage.jsx`
- `src/components/train/StationTimeline.jsx`
- `src/components/history/ReceiptHistory.jsx`
- `src/assets/yatrasetu-hero.webp`
- `docs/UI_REDESIGN_REPORT.md`

## Verification

- ESLint and the Vite production build passed.
- All 66 tests in 19 Vitest files passed. Regression tests cover train search, linked journeys, timeline expansion and existing payment feedback and receipt UI.
- `npm run test:payments` passed the migration, capture idempotency, amount validation, receipt retry, immutability, refund and RLS checks. The PDF receipt rendered and parsed successfully.
- Browser checks covered the landing, live status, services, about, contact, login and registration pages at 360, 390, 768, 1024, 1440 and 1920 pixels. Document and body widths did not exceed the viewport. Mobile navigation and secure new-tab link attributes were checked.
- Authenticated customer/admin pages were not visually verified with a live account. Their responsive layouts and real payment/provider flows still need an authenticated staging review. Browser width checks do not establish that every control is visually unclipped.
- The build reports an existing large JavaScript chunk warning. The production build succeeds.
