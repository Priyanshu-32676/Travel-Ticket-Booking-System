# Phase 13C.1 — Policy Management Architecture Audit

## 1. Root Cause for All Three Unpublished Policies
All three public policy pages (`/terms`, `/privacy`, `/refund-policy`) currently display **"Policy Not Yet Published"** because:
1. [AgencyContext.jsx](file:///D:/Desktop/Hackathon/Travel-Ticket-Booking-System/frontend/src/context/AgencyContext.jsx#L49-L51) maps `termsText`, `privacyText`, and `refundText` from `data.terms_and_conditions || ''`, `data.privacy_policy || ''`, and `data.refund_policy || ''`.
2. [AdminSettingsPage.jsx](file:///D:/Desktop/Hackathon/Travel-Ticket-Booking-System/frontend/src/pages/admin/AdminSettingsPage.jsx) does **not** expose any UI fields to view or edit `terms_and_conditions`, `privacy_policy`, or `refund_policy`, so those columns remain empty (`''` / `NULL`) in `agency_settings`.

## 2. Exact Field Mapping
| Frontend Property (`AgencyContext.jsx`) | Expected RPC/DB Column | `PolicyPage.jsx` `POLICY_CONFIG` |
|---|---|---|
| `termsText` | `terms_and_conditions` | `terms` (`field: 'termsText'`) |
| `privacyText` | `privacy_policy` | `privacy` (`field: 'privacyText'`) |
| `refundText` | `refund_policy` | `refund` (`field: 'refundText'`) |

## 3. Existing Admin Configuration Capabilities
- `AdminSettingsPage.jsx` currently manages agency contact details, payment instructions, and Tatkal limits, but has **no** policy editor for Terms, Privacy, or Refund & Cancellation policies.
- Policy updates are reflected dynamically without redeployment once populated in `agency_settings` and returned by the public settings RPC.
- Policies are rendered as plain text (`whitespace-pre-line`).
- There is currently no dedicated `published_at` or `last_updated` timestamp per policy.

## 4. Existing Business Rules (for Future Policy Drafting)
- **Booking & Quotation**: Customer submits a request -> Admin reviews and issues a quotation with fare and service charges -> Customer reviews and pays.
- **Ticket Issuance**: Confirmed digital tickets are delivered via `My Bookings` and email.
- **Refunds**: When a ticket cannot be booked, admin initiates a full refund of the verified payment. Refund initiation is targeted within **1 hour of approval**; actual bank credit time depends on the customer's bank or payment provider.

## 5. Missing Features & Recommended Plan
- **Database Migration**: Only needed if `agency_settings` lacks `terms_and_conditions`, `privacy_policy`, `refund_policy`, or `updated_at` in the public settings RPC projection (verify live schema before adding).
- **Admin UI**: Add a Policy Management section in `AdminSettingsPage.jsx` allowing verified admins to edit and save Terms, Privacy, and Refund & Cancellation policies.
- **Frontend**: `PolicyPage.jsx` already supports loading skeletons, error retry, and `"Policy Not Yet Published"` fallback.
