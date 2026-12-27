# Issue #3 — Backend Change Plan & Impact Analysis

## 1. Overview
This document analyzes Member 2's requirements from GitHub Issue #3 and `origin/feature/frontend:docs/BACKEND_REQUIREMENTS.md` against the deployed Phase 1–5 backend and undeployed Phase 6 migration (`20261227090000_tickets_settings_notifications_invites.sql`).

**Previously deployed migrations (7) remain untouched.**

---

## 2. Change-by-Change Impact Analysis

### 2.1 Travel Type Restriction (`Flight`, `Train`, `Bus`)
- **Current**: `bookings.travel_type` CHECK allows `('Flight', 'Train', 'Bus', 'Hotel', 'Other')`.
- **Required**: New bookings restricted to `('Flight', 'Train', 'Bus')`.
- **Migration Strategy**:
  - Do not delete or rewrite existing rows.
  - Enforce `p_travel_type IN ('Flight', 'Train', 'Bus')` in `public.create_booking(...)` and optionally add `NOT VALID` CHECK constraint if desired.

### 2.2 Database-Controlled Admin Creation (Replacing Invitations)
- **Current**: Phase 6 implemented `invite_admin` and `accept_admin_invitation` Edge Functions + `create_admin_invitation_record` / `accept_admin_invitation_tx`.
- **Required**: Admins are created only in the database by the owner (`provision_first_admin.sql` / owner SQL script). `invite_admin` and `accept_admin_invitation` are **not used** by the frontend.
- **Plan**:
  - Omit `invite_admin` and `accept_admin_invitation` from Phase 6 deployment.
  - Leave `public.admin_invitations` table intact, protected (RLS deny-by-default), and unused.
  - Provide an owner-only `supabase/scripts/provision_additional_admin.sql` script (advisory-locked, verified Auth user required, logs to `audit_logs`).

### 2.3 Urgent Train Booking Requirements (Tatkal & Normal)
- **Current**: `bookings` and `create_booking` have no train-specific columns.
- **Required** (from `BACKEND_REQUIREMENTS.md` §1.1):
  - On `public.bookings`:
    - `booking_type` (`TEXT`, CHECK `booking_type IN ('normal', 'tatkal')`, nullable for non-train)
    - `train_number_or_name` (`TEXT`, nullable)
    - `train_class` (`TEXT`, CHECK `train_class IN ('1A','2A','3A','3E','CC','EC','SL','2S')`, nullable)
    - `boarding_station` (`TEXT`, nullable)
    - `berth_preference` (`TEXT`, nullable) *(or per-passenger if preferred — see Unresolved Questions)*
  - On `public.agency_settings`:
    - `tatkal_customer_cutoff_label` (`TEXT`, nullable)
    - `tatkal_max_passengers` (`INTEGER`, DEFAULT `4`, CHECK `tatkal_max_passengers > 0`)
  - Update `public.create_booking(...)` with optional default-NULL parameters (`p_booking_type`, `p_train_number_or_name`, `p_train_class`, `p_boarding_station`, `p_berth_preference`) to avoid PostgreSQL function overloads and preserve backward compatibility.

### 2.4 Revised Ticket Workflow (`confirm_booking` BEFORE `upload_confirmed_ticket`)
- **Current Phase 6**: `confirm_booking` requires `EXISTS (SELECT 1 FROM public.tickets WHERE booking_id = p_booking_id)`.
- **Required**:
  - `payment_verified` → `booking_in_progress` (`start_booking_processing`) → `confirmed` (`confirm_booking`, **without** requiring a ticket yet) → ticket uploaded (`upload_confirmed_ticket` allowed when `status IN ('booking_in_progress', 'confirmed')`).
  - `upload_confirmed_ticket` inserts a customer notification (`"Confirmed ticket uploaded"`) and audit log.
  - Add `replace_confirmed_ticket` support or allow replacing a wrongly uploaded ticket.

### 2.5 Primary Admin Contact & Per-Admin Payment QR
- **Required**:
  - `agency_settings.primary_admin_id` (`UUID`, FK -> `profiles.id`) or `is_primary_admin` flag on `user_roles` / `agency_settings` for customer-visible primary contact.
  - Per-admin UPI ID / QR path stored on an admin-scoped settings/profile structure (or `admin_payment_profiles`), with private `agency-assets` storage and 60s signed URLs via `get_signed_download_url`.
  - Capture payment recipient snapshot on `payments` / `quotations` so changing an admin's QR never alters historical payment records.

### 2.6 Ticket-Wise Revenue & Profit
- **Required**:
  - Distinguish: `quotations.amount` (base fare), `quotations.service_charge`, `quotations.total_amount` (customer payment), and `actual_ticket_cost` (`NUMERIC(12,2)`) to compute `profit = total_amount - actual_ticket_cost`.
  - Restrict `actual_ticket_cost` and profit reporting to admins only (never exposed to customers).

### 2.7 `get_signed_download_url` Documentation Alignment
- **Deployed Phase 5**: Accepts `{ receipt_id }`, returns `{ signedUrl, expiresIn: 60 }`.
- **Planned Phase 6**: Extends to `{ ticket_id }` and `{ agency_asset: 'logo' | 'payment_qr' }`.

---

## 3. Proposed New Migration Filenames
- Update undeployed `20261227090000_tickets_settings_notifications_invites.sql` (remove `invite_admin` / `accept_admin_invitation` RPCs, allow `confirm_booking` before ticket upload, allow `upload_confirmed_ticket` on `confirmed` bookings).
- Add `20261227093000_issue3_train_and_revenue_extensions.sql` for train columns, Tatkal settings, primary admin contact, and `actual_ticket_cost`.

---

## 4. Unresolved Questions for Team Confirmation
1. Should `berth_preference` live on `bookings` (as listed in `BACKEND_REQUIREMENTS.md` §1.1) or per-passenger on `passengers`?
2. Should `actual_ticket_cost` be entered by the admin during `confirm_booking` or `upload_confirmed_ticket`?
3. Should per-admin UPI/QR be stored in a new `admin_payment_profiles` table or on `agency_settings`?
