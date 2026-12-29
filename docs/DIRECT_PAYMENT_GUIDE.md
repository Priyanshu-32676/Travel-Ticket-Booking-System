# Direct Quotation Payment Guide

## Workflow
1. Admin sends a quotation (`booking.status = 'quotation_sent'`, `quotation.status = 'sent'`).
2. Customer views the quotation and sees the payment instructions, collector UPI ID/QR, and receipt upload form immediately.
3. Customer submits UTR and payment receipt via `submit_payment` Edge Function.
4. `private.finalize_payment_submission` validates the quotation expiry (`valid_until > clock_timestamp()`), atomically updates `quotations.status = 'accepted'` and `accepted_at = clock_timestamp()` if `status = 'sent'`, inserts the payment record, and transitions `bookings.status` to `receipt_submitted`.

## Backward Compatibility
- Existing `accept_quotation` RPC remains intact for any legacy callers.
- Bookings already in `payment_pending` or `payment_rejected` continue to work identically.
- Expired quotations (`valid_until < now`) are blocked from payment submission in both UI and database.
