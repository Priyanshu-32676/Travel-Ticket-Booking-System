# Phase 5 Payment & Receipt Testing Guide

## 1. Automated Tests
- **Edge Function Unit Tests**: `deno test supabase/functions/submit_payment/index.test.ts`
- **Database pgTAP Tests**: `supabase/tests/database/phase5_payment_receipts.test.sql`

## 2. Hosted Manual Integration Tests
1. **Valid Payment Submission**: Customer in `payment_pending` calls `submit_payment` with exact `amount`, `currency`, unique `utr_number`, and valid receipt (1 B – 10 MB) -> booking transitions to `receipt_submitted`.
2. **Admin Verification**: Assigned admin calls `start_payment_verification` (`payment_verification`), then `verify_payment(p_payment_id, true)` (`payment_verified`).
3. **Rejection & Resubmission**: Admin calls `reject_payment(p_payment_id, reason)` (`payment_rejected`); customer resubmits new UTR + receipt via `submit_payment` (`receipt_submitted`), preserving the rejected payment record.
4. **Signed Download**: Customer or assigned admin calls `get_signed_download_url({ receipt_id })` -> receives 60-second signed URL; cross-customer calls return `403`.
