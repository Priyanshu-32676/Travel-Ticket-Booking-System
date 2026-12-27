# Testing Report — YatraSetu Travels

- **Automated Deno**: `deno check` passed on all 6 Edge Functions; `deno test` passed (**8 passed, 0 failed**).
- **Manual E2E**: All major customer and administrator workflows manually tested by the project developer against `fzrmbcinmqgiwwjirnax`.
- **Pending Automated DB**: Live pgTAP execution (`schema.test.sql`, `constraints.test.sql`, `phase3_auth_rls.test.sql`, `phase4_booking_quotation.test.sql`, `phase5_payment_receipts.test.sql`, `phase6_final.test.sql`, `phase6b.test.sql`, `test_phase7a.sql`).
