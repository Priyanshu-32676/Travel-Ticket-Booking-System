# Backend Requirements & Open Questions for Member 1

This document lists the remaining backend items needed by the React frontend (`feature/frontend`), aligned with `docs/DATABASE_SCHEMA.md`, `docs/BACKEND_CONTRACT.md`, `docs/SECURITY_RULES.md`, and `docs/AUTH_SETUP.md` on `origin/feature/supabase-backend`.

> **Admin Provisioning Note:** Admins are created **only in the database** by Member 1 (e.g. via `supabase/scripts/provision_first_admin.sql` or direct DB assignment). There is no admin registration, admin invitation, invitation-acceptance UI, or Admin Management screen in the frontend. The `invite_admin` and `accept_admin_invitation` Edge Functions are **not used** by the frontend.

---

## 1. Pending Backend Items

### 1.1 Train Booking Fields & Tatkal Rules
- **Screen:** Customer New Booking (`NewBookingPage`), Booking Details (`BookingDetailsPage`), Admin Bookings (`AdminBookingsPage`, `AdminBookingDetailPage`)
- **Fields / Function Needed:**
  - Columns on `bookings` and corresponding parameters on `create_booking`:
    - `booking_type` (`text`, allowed values: `'normal'`, `'tatkal'`, nullable or `'normal'` for non-train)
    - `train_number_or_name` (`text`, nullable for non-train)
    - `train_class` (`text`, allowed values: `'1A'`, `'2A'`, `'3A'`, `'3E'`, `'CC'`, `'EC'`, `'SL'`, `'2S'`)
    - `boarding_station` (`text`, nullable for non-train)
  - Column on `passengers` (and in `p_passengers` JSONB array on `create_booking`):
    - `berth_preference` (`text`, nullable — **per passenger**, not per booking)
  - Configurable Tatkal fields on `agency_settings` (and `update_agency_settings`):
    - `tatkal_customer_cutoff_label` (`text`, nullable — informational only; Tatkal timings never block a request)
    - `tatkal_max_passengers` (`integer`, default `4`, `CHECK > 0`)
- **Who May Access:**
  - `create_booking`: authenticated `customer`
  - `bookings`: `customer` (own rows), `admin` (all rows)
  - `agency_settings`: `customer` / `admin` `SELECT`; `admin` `UPDATE`
- **Waiting Frontend Files:**
  - `src/pages/customer/NewBookingPage.jsx`
  - `src/services/bookingService.js`
  - `src/pages/admin/AdminSettingsPage.jsx`

### 1.2 Storage Upload Paths & Policies (`payment-receipts`, `confirmed-tickets`, `agency-assets`)
- **Screen:** Customer Payment Upload (`BookingDetailsPage`), Admin Tickets (`AdminTicketsPage`), Admin Settings (`AdminSettingsPage`)
- **Fields / Function Needed:**
  - Exact object path format required by storage RLS policies for:
    - `payment-receipts`: e.g. `<customer_id>/<booking_id>/<uuid>-<filename>` (JPG, PNG, WEBP, PDF <= 10 MB)
    - `confirmed-tickets`: e.g. `<booking_id>/<uuid>-<filename>` (PDF, JPG, PNG, WEBP <= 20 MB)
    - `agency-assets`: e.g. `logo/<filename>` and `qr/<filename>`
  - Storage `INSERT` (and `SELECT` if needed) RLS policies on `storage.objects` for each bucket.
- **Who May Access:**
  - `payment-receipts`: authenticated `customer` `INSERT` for own booking; `admin` `SELECT` via `get_signed_download_url`
  - `confirmed-tickets`: authenticated `admin` `INSERT`; `customer` (own booking) and `admin` `SELECT` via `get_signed_download_url`
  - `agency-assets`: authenticated `admin` `INSERT`/`UPDATE`; `authenticated` `SELECT` via `get_signed_download_url`
- **Waiting Frontend Files:**
  - `src/components/payment/PaymentUploadForm.jsx`
  - `src/services/paymentService.js`
  - `src/pages/admin/AdminTicketsPage.jsx`

### 1.3 Payment Edge Function Name Clarification
- **Screen:** Customer Payment Upload (`BookingDetailsPage`)
- **Fields / Function Needed:**
  - `BACKEND_CONTRACT.md` defines `submit_payment`, while `SECURITY_RULES.md` (Section 4.1) mentions `submit_payment_with_receipt`. Confirm the exact deployed Edge Function name (`submit_payment` is currently invoked in `paymentService.js`).
- **Who May Access:** Authenticated `customer`
- **Waiting Frontend Files:**
  - `src/services/paymentService.js`

### 1.4 Public Agency Contact Details & Policy Text (`anon` Access)
- **Screen:** Public Home (`HomePage`), Contact (`ContactPage`), Register (`RegisterPage`), Policy pages (`/terms`, `/privacy`, `/refund-and-cancellation`)
- **Fields / Function Needed:**
  - Public (`anon`) `SELECT` access (either RLS policy on `agency_settings` or a dedicated `public_agency_info` view/RPC) exposing only non-sensitive public fields:
    - `agency_name` (`text`)
    - `phone` (`text`)
    - `email` (`text`)
    - `address` (`text`)
    - `logo_path` (`text`)
    - `terms_text` (`text`, nullable)
    - `privacy_text` (`text`, nullable)
    - `refund_text` (`text`, nullable)
  - Payment instructions column on `agency_settings` (and `update_agency_settings`):
    - `payment_instructions` (`text`, nullable)
- **Who May Access:**
  - `anon` and `authenticated`: `SELECT` public fields and policy text
  - `admin`: `UPDATE` via `update_agency_settings`
- **Waiting Frontend Files:**
  - `src/context/AgencyContext.jsx`
  - `src/pages/public/ContactPage.jsx`
  - `src/pages/public/PolicyPage.jsx`
  - `src/pages/auth/RegisterPage.jsx`
  - `src/components/payment/PaymentInstructions.jsx`
  - `src/pages/admin/AdminSettingsPage.jsx`

### 1.5 Mobile Number + Password Login
- **Screen:** Login (`LoginPage`), Register (`RegisterPage`)
- **Fields / Function Needed:**
  - Documented flow for mobile number (`+91` E.164) + password sign-in when email verification is required (e.g. syncing `auth.users.phone` on signup and enforcing unique phone numbers across accounts).
- **Who May Access:** `anon` (sign-in / sign-up)
- **Waiting Frontend Files:**
  - `src/services/authService.js`
  - `src/pages/auth/LoginPage.jsx`
  - `src/pages/auth/RegisterPage.jsx`

### 1.6 Travel Types (`Hotel` and `Other`)
- **Screen:** New Booking (`NewBookingPage`), My Bookings (`MyBookingsPage`), Admin Bookings (`AdminBookingsPage`)
- **Details:** `bookings.travel_type` allows `'Flight'`, `'Train'`, `'Bus'`, `'Hotel'`, `'Other'`. The frontend intentionally offers only `'Flight'`, `'Train'`, and `'Bus'` (with `'Train'` disabled until train fields are added).
- **Waiting Frontend Files:** None (confirmation only).

### 1.7 Ticket Confirmation Order, Actual Ticket Cost & Ticket Replacement
- **Screen:** Admin Booking Detail (`AdminBookingDetailPage`), Admin Tickets (`AdminTicketsPage`), Customer Booking Details (`BookingDetailsPage`)
- **Fields / Function Needed:**
  - Required admin-only column on `tickets` and parameter on `upload_confirmed_ticket`:
    - `actual_ticket_cost` (`numeric(12,2)`, NOT NULL, `CHECK >= 0`, visible to `admin` only — never exposed to `customer`)
  - Allow `confirm_booking` to confirm a booking even if a ticket has not been uploaded yet (so the customer sees `"Booking confirmed. Your ticket will appear here soon."`).
  - Allow `upload_confirmed_ticket` to run when `bookings.status` is `'confirmed'` (in addition to `'booking_in_progress'`), and insert a customer `notifications` row when a ticket is uploaded.
  - Add a mechanism (RPC or Edge Function) to replace a wrongly uploaded ticket (updating/replacing the `tickets` record and cleaning up the old storage object).
- **Who May Access:** Authenticated `admin`
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminBookingDetailPage.jsx`
  - `src/pages/admin/AdminTicketsPage.jsx`
  - `src/services/adminService.js`

### 1.8 Admin Attribution Across Actions
- **Screen:** Admin Booking Detail (`AdminBookingDetailPage`), Admin Activity Logs (`AdminActivityLogsPage`)
- **Fields / Function Needed:**
  - Record which admin (`actor_id` / `changed_by` / `verified_by` / `uploaded_by`) handled each action across `booking_status_history`, `payments`, `tickets`, and `audit_logs`, and expose actor names (`profiles.full_name`) to admins.
- **Who May Access:** Authenticated `admin`
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminBookingDetailPage.jsx`
  - `src/pages/admin/AdminActivityLogsPage.jsx`
  - `src/services/adminService.js`

### 1.9 Equal Admin Permissions
- **Details:** All admins have equal permissions (every admin can view all revenue and manage operations). There is no primary admin; the public Contact page shows only the agency name, phone, email, and address from `get_public_agency_info()`.

### 1.10 Admin Payment Details, QR Storage & Quotation Collector Snapshot
- **Screen:** Admin My Payment Details (`AdminPaymentDetailsPage`), Admin Quotations (`AdminQuotationsPage`), Admin Payments (`AdminPaymentsPage`), Customer Booking Details (`BookingDetailsPage`)
- **Fields / Function Needed:**
  - Admin payment details table (owner-editable only, with change history):
    - `admin_id` (`uuid`, FK -> `profiles.id`)
    - `account_holder_name` (`text`, NOT NULL)
    - `upi_id` (`text`, NOT NULL)
    - `qr_path` (`text`, NOT NULL)
    - `updated_at` (`timestamptz`)
  - Private QR storage bucket/path policy for admin QR images (`image/jpeg`, `image/png`, `image/webp`, up to 5 MB), editable only by the owning admin.
  - On `quotations` (and enforced by `send_quotation`):
    - Only the booking's **assigned admin** (`bookings.assigned_admin_id`) can send the quotation.
    - Block `send_quotation` if the assigned admin has no payment details.
    - Save `collector_admin_id`, `collector_account_name`, `collector_upi_id`, and `collector_qr_path` snapshot on the quotation when sent so later QR/UPI edits do not alter already-sent quotations.
  - Expose the collector's `account_holder_name` and `upi_id` on `payments` / `AdminPaymentsPage` so verifying admins know which account should have received the funds.
- **Who May Access:**
  - Admin payment details: owning `admin` (`SELECT`/`INSERT`/`UPDATE`); `admin` (`SELECT` for payment verification).
  - Quotation collector snapshot: `customer` (own accepted/sent quotation) and `admin`.
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminPaymentDetailsPage.jsx`
  - `src/pages/admin/AdminQuotationsPage.jsx`
  - `src/pages/admin/AdminPaymentsPage.jsx`
  - `src/components/payment/PaymentInstructions.jsx`
  - `src/pages/customer/BookingDetailsPage.jsx`

### 1.11 Admin Revenue Report
- **Screen:** Admin Revenue Reports (`AdminReportsPage`)
- **Fields / Function Needed:**
  - Secure admin-only view or SQL RPC returning one row per issued ticket with verified payments only (excluding rejected, pending, cancelled, and refunded payments):
    - `ticket_date` (`timestamptz`)
    - `payment_verified_at` (`timestamptz`)
    - `journey_date` (`date`)
    - `booking_reference` (`text`)
    - `ticket_number` (`text`)
    - `customer_name` (`text`)
    - `travel_type` (`text`)
    - `collector_admin_id` (`uuid`), `collecting_admin_name` (`text`)
    - `total_paid` (`numeric(12,2)`), `actual_ticket_cost` (`numeric(12,2)`), `agency_earning` (`numeric(12,2)` = `total_paid - actual_ticket_cost`)
- **Who May Access:** Authenticated `admin` only.
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminReportsPage.jsx`
  - `src/services/adminService.js`

### 1.12 Admin Ticket Deletion (Audit-Safe)
- **Screen:** Admin Tickets (`AdminTicketsPage`)
- **Fields / Function Needed:**
  - Edge Function `delete_confirmed_ticket` (or SQL RPC + storage cleanup) allowing an `admin` to delete **only** a wrongly uploaded ticket (`tickets` row and its `confirmed-tickets` storage object), with a required `reason` (`text`).
  - Must **never** delete `bookings`, `payments`, `quotations`, `booking_status_history`, or `audit_logs`.
  - Must record an immutable `audit_logs` entry (`actor_id`, `action = 'delete_ticket'`, `table_name = 'tickets'`, `record_id`, `reason`).
  - Update booking status back to `booking_in_progress` if the deleted ticket was the only ticket on a `confirmed` booking (or keep `booking_in_progress`).
- **Who May Access:** Authenticated `admin` only.
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminTicketsPage.jsx`
  - `src/services/adminService.js`

### 1.13 Booking Refunds (Ticket Not Available)
- **Screens:** `AdminBookingDetailPage`, `AdminBookingsPage`, `BookingDetailsPage`
- **Statuses / Timeline Needed:**
  - `payment_verified` -> `refund_processing` -> `refunded`
- **Fields / Functions Needed:**
  - Admin action **"Ticket not available"**: RPC (e.g. `mark_ticket_unavailable`) requiring `p_booking_id` (`uuid`) and `p_reason` (`text`), transitioning booking to `refund_processing` and storing the reason (`refund_reason` / `unavailable_reason`).
  - Customer action on `refund_processing`: RPC allowing the booking's customer to submit/update their `customer_refund_upi_id` (`text`), while displaying `"Ticket not available. Refund is processing"` and the admin's reason.
  - Admin action **"Mark as refunded"**: RPC (e.g. `mark_booking_refunded`) requiring `p_booking_id` (`uuid`), `p_refund_amount` (`numeric(12,2)`), `p_refund_utr` (`text`), and `p_refunded_at` (`timestamptz` or `date`), transitioning booking to `refunded`.
  - Expose `refund_reason`, `customer_refund_upi_id`, `refund_amount`, `refund_utr`, and `refunded_at` on `bookings` (or a `booking_refunds` table) for customer (own booking) and admin reads.
  - Support filtering by `refund_processing` (`"Refunds pending"`) in admin booking lists.
- **Who May Access:**
  - `admin`: mark ticket unavailable, view customer refund UPI ID, mark as refunded, filter `"Refunds pending"`.
  - `customer`: view refund status/reason/details for own booking and submit own refund UPI ID.
- **Waiting Frontend Files:**
  - `src/pages/admin/AdminBookingDetailPage.jsx`
  - `src/pages/admin/AdminBookingsPage.jsx`
  - `src/pages/customer/BookingDetailsPage.jsx`
  - `src/services/adminService.js`
  - `src/services/bookingService.js`

---

## 2. Open Questions from `docs/FRONTEND_QUESTIONS.md`
1. Are the tables, RPCs, Edge Functions, and storage buckets currently deployed to the Supabase project (`fzrmbcinmqgiwwjirnax`)?
2. What are the exact receipt upload path format and storage `INSERT` policy for `payment-receipts` (and `confirmed-tickets`)?
3. `BACKEND_CONTRACT.md` names `submit_payment` while `SECURITY_RULES.md` names `submit_payment_with_receipt`. Which Edge Function name is deployed?
4. Can unauthenticated visitors (`anon`) read public agency contact details (`phone`, `email`, `address`)?
5. How will mobile number + password login work alongside email-verified signup?
6. When will train fields (`booking_type`, train number/name, class, boarding station, berth preference) be added to `bookings` and `create_booking`?
7. Where do `payment_instructions` and owner-approved policy texts (`terms`, `privacy`, `refund_and_cancellation`) come from?
8. `bookings.travel_type` includes `Hotel` and `Other`; the frontend will not offer them. Is that fine?
