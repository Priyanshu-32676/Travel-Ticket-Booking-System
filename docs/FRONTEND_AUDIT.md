# Frontend Audit Report

**Audited Commit**: `fbcce764ec75a596974d722edaaf90bb43e5293e` (`origin/feature/frontend`)  
**Frontend Directory**: `D:\Desktop\Hackathon\Travel-Ticket-Booking-System\frontend`  
**Build Check**: `npm.cmd run build` (`vite build`) **Passed** in `5.23s` (0 errors; no `lint` or `test` scripts in `package.json`).

## 1. Discovered Pages (27 Total)
- **Public (5)**: `HomePage.jsx`, `ServicesPage.jsx`, `ContactPage.jsx`, `PolicyPage.jsx`, `NotFoundPage.jsx`
- **Auth (5)**: `LoginPage.jsx`, `RegisterPage.jsx`, `VerifyEmailPage.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`
- **Customer (7)**: `CustomerDashboardPage.jsx`, `NewBookingPage.jsx`, `MyBookingsPage.jsx`, `BookingDetailsPage.jsx`, `MyTicketsPage.jsx`, `NotificationsPage.jsx`, `ProfilePage.jsx`
- **Admin (10)**: `AdminDashboardPage.jsx`, `AdminBookingsPage.jsx`, `AdminBookingDetailPage.jsx`, `AdminCustomersPage.jsx`, `AdminQuotationsPage.jsx`, `AdminPaymentsPage.jsx`, `AdminTicketsPage.jsx`, `AdminSettingsPage.jsx`, `AdminActivityLogsPage.jsx`, `AdminReportsPage.jsx`

## 2. Key Findings & Mismatches
1. **RLS vs Direct Queries**:
   - `frontend/src/services/adminService.js:711` queries `audit_logs` directly; Phase 3 RLS intentionally denies direct client `SELECT` on `audit_logs`.
   - `frontend/src/services/adminService.js:305` queries `user_roles` for all customers; Phase 3 RLS (`user_roles_select_own`) restricts `user_roles` to `user_id = auth.uid()`.
2. **Phase 6 Backend Dependencies**:
   - `start_booking_processing`, `confirm_booking`, `update_agency_settings`, `upload_confirmed_ticket`, `mark_notification_read`, `invite_admin`, and `accept_admin_invitation` are not yet deployed (pending Phase 6).
3. **Runtime Testing**:
   - Production build passes; end-to-end runtime flows against hosted Supabase remain **Implemented but untested** pending live browser verification.
