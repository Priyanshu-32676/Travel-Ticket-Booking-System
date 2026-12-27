# Backend Integration Contract

## 1. Overview
This document defines the SQL RPCs and Supabase Edge Functions for the **Travel Agency Booking Management System**.

## 2. Complete Operation List

| Operation | Type | Required Role | Allowed Current Status | Resulting Status |
| :--- | :--- | :--- | :--- | :--- |
| `create_booking` | SQL RPC | `customer` | *(new)* | `request_submitted` |
| `start_booking_review` | SQL RPC | `admin` | `request_submitted` | `under_review` |
| `create_quotation` | SQL RPC | `admin` | `under_review` | `under_review` (draft) |
| `update_quotation` | SQL RPC | `admin` | `under_review` | `under_review` (draft) |
| `send_quotation` | SQL RPC | `admin` | `under_review`, `quotation_rejected` | `quotation_sent` |
| `expire_quotations` | SQL RPC | `admin` / system | `quotation_sent` | `quotation_sent` (quotation `expired`) |
| `accept_quotation` | SQL RPC | `customer` | `quotation_sent` | `payment_pending` |
| `reject_quotation` | SQL RPC | `customer` | `quotation_sent` | `quotation_rejected` |
| `submit_payment` | Edge Function | `customer` | `payment_pending`, `payment_rejected` | `receipt_submitted` |
| `start_payment_verification` | SQL RPC | `admin` | `receipt_submitted` | `payment_verification` |
| `verify_payment` | SQL RPC | `admin` | `payment_verification` | `payment_verified` |
| `reject_payment` | SQL RPC | `admin` | `payment_verification` | `payment_rejected` |
| `start_booking_processing` | SQL RPC | `admin` | `payment_verified` | `booking_in_progress` |
| `upload_confirmed_ticket` | Edge Function | `admin` | `booking_in_progress` | `booking_in_progress` |
| `confirm_booking` | SQL RPC | `admin` | `booking_in_progress` | `confirmed` |
| `cancel_booking` | SQL RPC | `customer`, `admin` | `request_submitted`, `under_review`, `quotation_sent`, `quotation_rejected`, `payment_pending`, `payment_rejected` | `cancelled` |
| `mark_notification_read` | SQL RPC | `customer`, `admin` | *(any)* | *(unchanged)* |
| `update_agency_settings` | SQL RPC | `admin` | *(any)* | *(unchanged)* |
| `invite_admin` | Edge Function | `admin` | *(any)* | *(unchanged)* |
| `accept_admin_invitation` | Edge Function | `authenticated` | *(any)* | *(unchanged)* |
| `get_signed_download_url` | Edge Function | `customer`, `admin` | *(any)* | *(unchanged)* |

## 3. Operation Specifications

### 3.1 `create_booking` (SQL RPC)
- **Arguments**: `p_travel_type` (`text`), `p_source` (`text`), `p_destination` (`text`), `p_journey_date` (`date`), `p_return_date` (`date`), `p_special_requirements` (`text`), `p_passengers` (`jsonb` array of `{ full_name, age, gender, passenger_type }`)
- **Returns**: `jsonb` `{ booking_id, booking_reference, status }`

### 3.2 `start_booking_review` (SQL RPC)
- **Arguments**: `p_booking_id` (`uuid`)
- **Returns**: `jsonb` `{ booking_id, assigned_admin_id, status }`

### 3.3 `create_quotation` / `update_quotation` (SQL RPC)
- **Arguments**: `p_booking_id` (`uuid`) / `p_quotation_id` (`uuid`), `p_amount` (`numeric`), `p_service_charge` (`numeric`), `p_notes` (`text`), `p_valid_until` (`timestamptz`)
- **Returns**: `jsonb` `{ quotation_id, total_amount, status }` (`total_amount = amount + service_charge`)

### 3.4 `send_quotation` (SQL RPC)
- **Arguments**: `p_quotation_id` (`uuid`)
- **Returns**: `jsonb` `{ quotation_id, booking_id, status }`

### 3.5 `expire_quotations` (SQL RPC)
- **Arguments**: *(none)*
- **Returns**: `jsonb` `{ expired_count }`

### 3.6 `accept_quotation` (SQL RPC)
- **Arguments**: `p_quotation_id` (`uuid`)
- **Returns**: `jsonb` `{ booking_id, quotation_id, status, accepted_at }`

### 3.7 `reject_quotation` (SQL RPC)
- **Arguments**: `p_quotation_id` (`uuid`), `p_remarks` (`text`)
- **Returns**: `jsonb` `{ booking_id, quotation_id, status }`

### 3.8 `submit_payment` (Edge Function)
Validates the uploaded object in `payment-receipts` (existence, size <= 10 MB, MIME type) before calling internal DB finalization.
- **Arguments**: `{ booking_id: string, quotation_id: string, utr_number: string, file_path: string, file_name: string }`
- **Returns**: `{ payment_id, booking_id, status }`

### 3.9 `start_payment_verification` (SQL RPC)
- **Arguments**: `p_payment_id` (`uuid`)
- **Returns**: `jsonb` `{ payment_id, booking_id, status }`

### 3.10 `verify_payment` (SQL RPC)
- **Arguments**: `p_payment_id` (`uuid`)
- **Returns**: `jsonb` `{ payment_id, booking_id, status, verified_at }`

### 3.11 `reject_payment` (SQL RPC)
- **Arguments**: `p_payment_id` (`uuid`), `p_rejection_reason` (`text`)
- **Returns**: `jsonb` `{ payment_id, booking_id, status }`

### 3.12 `start_booking_processing` (SQL RPC)
- **Arguments**: `p_booking_id` (`uuid`)
- **Returns**: `jsonb` `{ booking_id, status }`

### 3.13 `upload_confirmed_ticket` (Edge Function)
Validates the uploaded object in `confirmed-tickets` (existence, size <= 20 MB, MIME type) before inserting into `tickets`.
- **Arguments**: `{ booking_id: string, ticket_number?: string, file_path: string, file_name: string }`
- **Returns**: `{ ticket_id, booking_id }`

### 3.14 `confirm_booking` (SQL RPC)
- **Arguments**: `p_booking_id` (`uuid`)
- **Returns**: `jsonb` `{ booking_id, status }`

### 3.15 `cancel_booking` (SQL RPC)
- **Arguments**: `p_booking_id` (`uuid`), `p_remarks` (`text`)
- **Returns**: `jsonb` `{ booking_id, status }`

### 3.16 `mark_notification_read` (SQL RPC)
- **Arguments**: `p_notification_id` (`uuid`)
- **Returns**: `jsonb` `{ notification_id, is_read }`

### 3.17 `update_agency_settings` (SQL RPC)
- **Arguments**: `p_agency_name` (`text`), `p_phone` (`text`), `p_email` (`text`), `p_address` (`text`), `p_logo_path` (`text`), `p_payment_qr_path` (`text`), `p_upi_id` (`text`), `p_currency` (`text`)
- **Returns**: `jsonb` `{ updated_at }`

### 3.18 `invite_admin` (Edge Function)
- **Arguments**: `{ email: string }`
- **Returns**: `{ invitation_id, expires_at }` (24h validity).

### 3.19 `accept_admin_invitation` (Edge Function)
- **Arguments**: `{ token: string }`
- **Returns**: `{ role: 'admin' }`

### 3.20 `get_signed_download_url` (Edge Function)
- **Arguments**: `{ bucket: 'payment-receipts' | 'confirmed-tickets' | 'agency-assets', path: string }`
- **Returns**: `{ signedUrl, expiresIn: 60 }`

## 4. Error Handling
All RPCs raise `P0001` with explicit error codes: `AUTH_REQUIRED`, `FORBIDDEN_ROLE`, `NOT_FOUND`, `INVALID_STATUS_TRANSITION`, `QUOTATION_EXPIRED`, `DUPLICATE_UTR`, `VALIDATION_ERROR`.

## 5. JavaScript Integration Examples

```javascript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

export async function createBooking(payload) {
  const { data, error } = await supabase.rpc('create_booking', payload);
  if (error) throw error;
  return data;
}

export async function submitPayment(payload) {
  const { data, error } = await supabase.functions.invoke('submit_payment', {
    body: payload,
  });
  if (error) throw error;
  return data;
}

export async function getSignedDownloadUrl(bucket, path) {
  const { data, error } = await supabase.functions.invoke('get_signed_download_url', {
    body: { bucket, path },
  });
  if (error) throw error;
  return data;
}
```
