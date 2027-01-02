# Phase 13D.6B — Confirmed Root Cause & Fixes

## 1. Root Cause of Previous E2E Failure
- **Failure**: `INVALID_STATUS_TRANSITION: Payment not in submitted state` in `supabase/tests/phase13d6_local_e2e.mjs`.
- **Root Cause (Test Script Defect)**: `phase13d6_local_e2e.mjs` previously inserted directly into `public.payments`, bypassing `submit_payment` / `finalize_payment_submission` RPCs and `payment-receipts` storage upload.
- **Resolution**: Updated `phase13d6_local_e2e.mjs` to upload a synthetic PNG receipt to `payment-receipts` and invoke `finalize_payment_submission` (the exact RPC invoked by `supabase/functions/submit_payment/index.ts`), followed by `start_payment_verification` and `verify_payment`.

## 2. Files Changed
- `supabase/tests/phase13d6_local_e2e.mjs`: Added non-local URL safety guard; replaced direct `payments` insert with `payment-receipts` upload + `finalize_payment_submission`; added duplicate UTR rejection, unauthorized ticket download rejection, and `lock_refund_destination` before `complete_refund`.
- `supabase/tests/phase13d6b_load_test.mjs`: Added 10/25/50 concurrent customer load test script with non-local URL safety guard.
- `PHASE13D6B_E2E_REPORT.md`, `PHASE13D6B_BUG_FIXES.md`, `PHASE13D6B_RELEASE_READINESS.md`: Phase 13D.6B verification documentation.
