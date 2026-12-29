# Brevo Setup Guide

## Required Supabase Edge Function Secrets
Configure the following secrets in Supabase (never commit them to Git):
- `BREVO_API_KEY`: Brevo transactional email API key.
- `EMAIL_FROM_ADDRESS`: Sender email address configured in Brevo (`yatrasetutravels30@gmail.com`; must be verified in Brevo before live sending).
- `EMAIL_FROM_NAME`: Sender display name (e.g., `YatraSetu Travels`).
- `APP_BASE_URL`: Production frontend URL (`https://yatrasetu-travels.netlify.app`).

## Deployment & Scheduling
1. Set secrets:
   ```bash
   npx supabase secrets set BREVO_API_KEY=... EMAIL_FROM_ADDRESS=... EMAIL_FROM_NAME="YatraSetu Travels" APP_BASE_URL="https://yatrasetu-travels.netlify.app"
   ```
2. Deploy `process_email_outbox` with `--no-verify-jwt` (the function itself enforces `service_role` Bearer authentication).
3. Configure a cron/scheduler (e.g. `pg_cron` + `pg_net` or external scheduler) to POST to `process_email_outbox` with the `service_role` key.
