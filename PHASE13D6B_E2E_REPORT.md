# Phase 13D.6B — E2E & Concurrent Load Verification Report

**Project**: YatraSetu Travels
**Branch**: `feature/frontend` (`HEAD`: `eb5b582`, synchronized with `origin/main` `ab54446`)
**Environment**: Local Supabase (`http://127.0.0.1:54321`, Postgres `127.0.0.1:54322`, Mailpit `http://127.0.0.1:54324`), Docker `29.1.3` (Linux containers, 8 CPUs, C: 25.17 GB free, E: 109.51 GB free).

## 1. Local Database-Backed E2E Results (`supabase/tests/phase13d6_local_e2e.mjs`)

| Workflow | Classification | Evidence |
| --- | --- | --- |
| Customer registration → Login | **PASS** | Synthetic Customer A registered & signed in (`enable_confirmations=false` auto-confirmed locally); Customer B & Admin accounts verified. |
| Normal Train, Tatkal, Flight, Bus bookings | **PASS** | All 4 booking types created via `create_booking` RPC. |
| Admin booking visibility | **PASS** | Admin with `user_roles.role = 'admin'` queried booking (`request_submitted`). |
| Admin quotation generation → Customer review | **PASS** | `start_booking_review`, `create_quotation`, `send_quotation`, and customer `quotations` read verified. |
| Payment submission, receipt upload & verification | **PASS** | Receipt uploaded to `payment-receipts`; `finalize_payment_submission` + `start_payment_verification` + `verify_payment` (`p_bank_verified: true`) transitioned booking to `payment_verified`. |
| Invalid amount & duplicate UTR rejection | **PASS** | Negative amount and duplicate UTR rejected by `finalize_payment_submission`. |
| Ticket PDF upload, download & unauthorized rejection | **PASS** | Synthetic PDF uploaded to `tickets` bucket, `confirm_booking` transitioned booking to `confirmed`, `service_role` signed URL succeeded, Customer B signed URL rejected. |
| Refund initiation, destination lock & completion | **PASS** | Separate Tatkal booking: `initiate_refund` → `submit_refund_upi` → `lock_refund_destination` → `complete_refund` → booking `refunded`. |
| Email outbox events | **PASS** | 12 `email_outbox` rows persisted across booking/payment/ticket/refund triggers. |
| Customer data isolation (RLS) | **PASS** | Customer B received 0 rows for Customer A's bookings and refunds. |
| Dashboard announcements CRUD & visibility | **PASS** | `set_dashboard_announcement` create → edit → clear (`null`) verified via Customer A `dashboard_announcement` read. |

## 2. Concurrent Customer Load Test (`supabase/tests/phase13d6b_load_test.mjs`)

| Concurrency | Total | Success | Failed | Error % | Avg (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Unique Bookings | Duplicates |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 10 | 10 | 0 | 0% | 150 | 154 | 169 | 169 | 10 | 0 |
| 25 | 25 | 25 | 0 | 0% | 196 | 212 | 236 | 236 | 25 | 0 |
| 50 | 50 | 50 | 0 | 0% | 269 | 259 | 388 | 390 | 50 | 0 |

## 3. Full Regression Suite

- `npm run lint`: **PASS** (0 errors)
- `npm test` (Vitest): **PASS** (16 files, 57 tests passed)
- `npm run build`: **PASS** (`vite build` succeeded)
- `npm run test:db` (PGlite): **PASS** (`phase9_pglite.mjs` 8/8 + `phase10_pglite.mjs` 7/7 across 20 migrations)
- `npm run test:e2e` (Playwright Chrome): **PASS** (9/9 tests in `e2e/phase13d4.spec.js` across `360px`–`1920px`, 46.3s)
- `git diff --check`: **PASS**
