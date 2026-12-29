# Member 2 Phase 10 Tasks

## Completed in `phase10-worktree`
- Updated `src/pages/customer/BookingDetailsPage.jsx`:
  - Enabled payment instructions and `PaymentUploadForm` directly when `booking.status === 'quotation_sent'` and quotation is not expired.
  - Removed mandatory `onAccept` button from `QuotationCard`.
  - Added notice explaining that submitting the payment receipt automatically accepts the quotation.
  - Added expired-quotation alert message when `validUntil` has passed.

## Follow-up Verification
- Verify end-to-end UI flow in staging/production after Phase 10 deployment.
