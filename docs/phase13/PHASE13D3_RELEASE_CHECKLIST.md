# Phase 13D.3 — Release Checklist

1. Apply `supabase/migrations/20261231090200_fix_email_outbox_stale_recovery.sql` to hosted Supabase before enabling high-volume email processing.
2. Verify Netlify environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) remain intact.
3. Merge `feature/frontend` into `main` via GitHub PR after review.
