# Phase 13D.3 — Load Test Results

- **Environment**: Isolated local `@electric-sql/pglite` instance with all 17 migrations applied (no production/hosted Supabase traffic).
- **Benchmark**: 50 sequential `claim_email_outbox_batch(10, 5)` operations executed with 0 errors.
- **Limitation**: In-memory WASM PGlite latency does not represent hosted Supabase network/connection-pool concurrency at 100–200 virtual users.
