# Database Schema Specification

## 1. Overview
This document defines the PostgreSQL database schema for the **Travel Agency Booking Management System** on Supabase.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    profiles ||--|| user_roles : "has_role"
    profiles ||--o{ bookings : "submits"
    profiles ||--o{ bookings : "assigned_to"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ audit_logs : "performs"
    profiles ||--o{ admin_invitations : "invites"

    bookings ||--|{ passengers : "includes"
    bookings ||--o{ quotations : "receives"
    bookings ||--o{ payments : "paid_via"
    bookings ||--o{ tickets : "delivers"
    bookings ||--o{ booking_status_history : "tracks"

    payments ||--o{ payment_receipts : "evidenced_by"
```

## 3. Exact Enumerations

### 3.1 User Roles (`user_roles.role`)
- `customer`
- `admin`

### 3.2 Travel Types (`bookings.travel_type`)
- `Flight`, `Train`, `Bus`, `Hotel`, `Other`

### 3.3 Booking Statuses (`bookings.status`)
`request_submitted`, `under_review`, `quotation_sent`, `quotation_rejected`, `payment_pending`, `receipt_submitted`, `payment_verification`, `payment_rejected`, `payment_verified`, `booking_in_progress`, `confirmed`, `cancelled`

## 4. Booking Status Transition Matrix

| Current Status | Allowed Next Status | Authorized Actor | Preconditions |
| :--- | :--- | :--- | :--- |
| *(none)* | `request_submitted` | `customer` | Authenticated customer submits booking with >= 1 passenger |
| `request_submitted` | `under_review` | `admin` | Admin claims/starts reviewing; `assigned_admin_id` set to valid admin |
| `request_submitted` | `cancelled` | `customer`, `admin` | Cancellation before payment submission |
| `under_review` | `quotation_sent` | `admin` | Active quotation created with `valid_until > now()` |
| `under_review` | `cancelled` | `customer`, `admin` | Cancellation before payment submission |
| `quotation_sent` | `payment_pending` | `customer` | Customer accepts quotation before `valid_until` |
| `quotation_sent` | `quotation_rejected` | `customer` | Customer rejects quotation |
| `quotation_sent` | `cancelled` | `customer`, `admin` | Cancellation before payment submission |
| `quotation_rejected` | `quotation_sent` | `admin` | Admin sends revised quotation |
| `quotation_rejected` | `cancelled` | `customer`, `admin` | Cancellation before payment submission |
| `payment_pending` | `receipt_submitted` | `customer` | Edge Function validates receipt & submits unique normalized UTR |
| `payment_pending` | `cancelled` | `customer`, `admin` | Cancellation before payment submission |
| `receipt_submitted` | `payment_verification` | `admin` | Admin begins verifying bank/UPI records |
| `payment_verification` | `payment_verified` | `admin` | Admin confirms funds received; no other verified payment for booking |
| `payment_verification` | `payment_rejected` | `admin` | Admin rejects payment with `rejection_reason` |
| `payment_rejected` | `receipt_submitted` | `customer` | Customer resubmits corrected UTR + receipt |
| `payment_rejected` | `cancelled` | `customer`, `admin` | Customer/admin cancels instead of resubmitting |
| `payment_verified` | `booking_in_progress` | `admin` | Admin starts issuing actual travel booking |
| `booking_in_progress` | `confirmed` | `admin` | Confirmed ticket uploaded & finalized via Edge Function |

## 5. Exact Table Definitions (13 Tables)

### 5.1 `profiles`
Customer email is managed by Supabase Auth (`auth.users`).
- `id` (`uuid`, PK, FK -> `auth.users.id` ON DELETE CASCADE)
- `full_name` (`text`, NOT NULL)
- `phone` (`text`, NULL)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)
- `updated_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.2 `user_roles`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `user_id` (`uuid`, UNIQUE, NOT NULL, FK -> `profiles.id` ON DELETE CASCADE)
- `role` (`text`, NOT NULL, DEFAULT `'customer'`, CHECK `role IN ('customer', 'admin')`)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.3 `agency_settings`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `agency_name` (`text`, NOT NULL)
- `phone` (`text`, NOT NULL)
- `email` (`text`, NOT NULL)
- `address` (`text`, NULL)
- `logo_path` (`text`, NULL)
- `payment_qr_path` (`text`, NULL)
- `upi_id` (`text`, NULL)
- `currency` (`text`, NOT NULL, DEFAULT `'INR'`) *(proposed default)*
- `updated_by` (`uuid`, NULL, FK -> `profiles.id` ON DELETE SET NULL)
- `updated_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.4 `bookings`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_reference` (`text`, UNIQUE, NOT NULL) *(server-generated)*
- `customer_id` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `travel_type` (`text`, NOT NULL, CHECK `travel_type IN ('Flight', 'Train', 'Bus', 'Hotel', 'Other')`)
- `source` (`text`, NOT NULL)
- `destination` (`text`, NOT NULL)
- `journey_date` (`date`, NOT NULL)
- `return_date` (`date`, NULL)
- `passenger_count` (`integer`, NOT NULL, CHECK `passenger_count > 0`)
- `special_requirements` (`text`, NULL)
- `status` (`text`, NOT NULL, DEFAULT `'request_submitted'`, CHECK `status IN ('request_submitted', 'under_review', 'quotation_sent', 'quotation_rejected', 'payment_pending', 'receipt_submitted', 'payment_verification', 'payment_rejected', 'payment_verified', 'booking_in_progress', 'confirmed', 'cancelled')`)
- `assigned_admin_id` (`uuid`, NULL, FK -> `profiles.id` ON DELETE SET NULL) *(validated against authorized admin)*
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)
- `updated_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.5 `passengers`
No identity document numbers are collected.
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_id` (`uuid`, NOT NULL, FK -> `bookings.id` ON DELETE CASCADE)
- `full_name` (`text`, NOT NULL)
- `age` (`integer`, NOT NULL, CHECK `age > 0 AND age <= 120`)
- `gender` (`text`, NOT NULL, CHECK `gender IN ('male', 'female', 'other')`)
- `passenger_type` (`text`, NOT NULL, CHECK `passenger_type IN ('adult', 'child', 'infant')`)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.6 `quotations`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_id` (`uuid`, NOT NULL, FK -> `bookings.id` ON DELETE CASCADE)
- `amount` (`numeric(12,2)`, NOT NULL, CHECK `amount >= 0`)
- `service_charge` (`numeric(12,2)`, NOT NULL, DEFAULT `0.00`, CHECK `service_charge >= 0`)
- `total_amount` (`numeric(12,2)`, NOT NULL, CHECK `total_amount = amount + service_charge AND total_amount > 0`)
- `currency` (`text`, NOT NULL, DEFAULT `'INR'`)
- `notes` (`text`, NULL)
- `status` (`text`, NOT NULL, DEFAULT `'draft'`, CHECK `status IN ('draft', 'sent', 'accepted', 'rejected', 'expired')`)
- `valid_until` (`timestamptz`, NOT NULL)
- `created_by` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `accepted_at` (`timestamptz`, NULL)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.7 `payments`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_id` (`uuid`, NOT NULL, FK -> `bookings.id` ON DELETE RESTRICT)
- `quotation_id` (`uuid`, NOT NULL, FK -> `quotations.id` ON DELETE RESTRICT)
- `customer_id` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `amount` (`numeric(12,2)`, NOT NULL, CHECK `amount > 0`)
- `currency` (`text`, NOT NULL, DEFAULT `'INR'`)
- `utr_number` (`text`, NOT NULL)
- `status` (`text`, NOT NULL, DEFAULT `'submitted'`, CHECK `status IN ('submitted', 'under_verification', 'verified', 'rejected')`)
- `verified_by` (`uuid`, NULL, FK -> `profiles.id` ON DELETE SET NULL)
- `verified_at` (`timestamptz`, NULL)
- `rejection_reason` (`text`, NULL)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)
- `updated_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.8 `payment_receipts`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `payment_id` (`uuid`, NOT NULL, FK -> `payments.id` ON DELETE CASCADE)
- `file_path` (`text`, UNIQUE, NOT NULL)
- `file_name` (`text`, NOT NULL)
- `mime_type` (`text`, NOT NULL, CHECK `mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')`)
- `file_size` (`integer`, NOT NULL, CHECK `file_size > 0 AND file_size <= 10485760`)
- `uploaded_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.9 `tickets`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_id` (`uuid`, NOT NULL, FK -> `bookings.id` ON DELETE RESTRICT)
- `ticket_number` (`text`, NULL)
- `file_path` (`text`, UNIQUE, NOT NULL)
- `file_name` (`text`, NOT NULL)
- `uploaded_by` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `uploaded_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.10 `booking_status_history`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `booking_id` (`uuid`, NOT NULL, FK -> `bookings.id` ON DELETE CASCADE)
- `old_status` (`text`, NULL)
- `new_status` (`text`, NOT NULL)
- `changed_by` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `remarks` (`text`, NULL)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.11 `notifications`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `user_id` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE CASCADE)
- `booking_id` (`uuid`, NULL, FK -> `bookings.id` ON DELETE CASCADE)
- `title` (`text`, NOT NULL)
- `message` (`text`, NOT NULL)
- `is_read` (`boolean`, NOT NULL, DEFAULT `false`)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.12 `audit_logs`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `actor_id` (`uuid`, NULL, FK -> `profiles.id` ON DELETE SET NULL)
- `action` (`text`, NOT NULL)
- `table_name` (`text`, NOT NULL)
- `record_id` (`uuid`, NULL)
- `details` (`jsonb`, NOT NULL, DEFAULT `'{}'::jsonb`)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

### 5.13 `admin_invitations`
- `id` (`uuid`, PK, DEFAULT `gen_random_uuid()`)
- `email` (`text`, NOT NULL)
- `invited_by` (`uuid`, NOT NULL, FK -> `profiles.id` ON DELETE RESTRICT)
- `token_hash` (`text`, UNIQUE, NOT NULL)
- `expires_at` (`timestamptz`, NOT NULL)
- `accepted_at` (`timestamptz`, NULL)
- `created_at` (`timestamptz`, NOT NULL, DEFAULT `now()`)

## 6. Indexes & Constraints
- `idx_user_roles_user_id` UNIQUE on `user_roles (user_id)`
- `idx_bookings_customer_status` on `bookings (customer_id, status)`
- `idx_bookings_status_created` on `bookings (status, created_at DESC)`
- `idx_passengers_booking_id` on `passengers (booking_id)`
- `idx_quotations_booking_status` on `quotations (booking_id, status)`
- `idx_payments_booking_id` on `payments (booking_id)`
- `idx_payments_utr_normalized` UNIQUE on `payments (UPPER(TRIM(utr_number)))`
- `idx_payments_one_verified_per_booking` UNIQUE on `payments (booking_id) WHERE status = 'verified'`
- `idx_payment_receipts_payment_id` on `payment_receipts (payment_id)`
- `idx_tickets_booking_id` on `tickets (booking_id)`
- `idx_status_history_booking` on `booking_status_history (booking_id, created_at)`
- `idx_notifications_user_unread` on `notifications (user_id, is_read)`
- `idx_audit_logs_actor_created` on `audit_logs (actor_id, created_at DESC)`
- `idx_admin_invitations_token` on `admin_invitations (token_hash)`
