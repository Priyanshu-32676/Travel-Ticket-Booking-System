# Automated Razorpay payments and receipts

## Flow

Customers accept a valid INR quotation, then open Razorpay Standard Checkout. The server reserves the order using the database quotation amount. A callback signature or signed webhook triggers a fresh Razorpay payment fetch. Only a matching, captured payment can advance the booking to payment verified. Ticket processing and confirmation remain separate admin actions.

A database transaction records the payment, immutable receipt snapshot, unique receipt number and gateway attempt. The receipt worker renders a private PDF. Its lease and deterministic object path make retries safe. A failed PDF generation never reverses a payment. The customer can see the preparation state and later use a 60-second signed URL. Ready receipts are also queued for the existing Brevo email worker when configured.

Checkout failures and dismissals do not mark bookings paid. An uncertain payment is checked against Razorpay before another checkout is opened. A timed-out order creation is recovered by its server-generated receipt if exactly one matching order is found. An unresolved reservation stays blocked for investigation. Razorpay does not reliably expose a separate QR-expiry callback, so dismissal alone is never treated as proof of expiry.

## Configuration

Use the existing Supabase project.

### Live status (30 December 2026)

Applied to the live project: migrations `20270102100000` and `20270103100000`, and the functions `create_razorpay_order`, `verify_razorpay_payment`, `razorpay_webhook`, `generate_payment_receipt`, `get_signed_download_url`, `submit_payment`, `upload_admin_payment_qr` and `upload_agency_asset`. Each deployed function is a one-line entry file that imports its source from this repository, pinned to commit `63b558b`. A later change in the repository therefore reaches the live project only after a new deployment with a new commit.

Not finished, so receipt PDFs are not produced yet:

- `20270105090000_service_role_payment_reads.sql` is not applied. Until it is, the receipt worker cannot read `payments` and every receipt stays in `pending`. Payment capture does not depend on it.
- `process_email_outbox` is still the older version. Deploy it only after that migration: the new version has no built-in fallback contact details, so without read access to `agency_settings` its emails would show none.
- `20270105100000_receipt_worker_secret_check.sql` and the matching `generate_payment_receipt` version are not live. They let the worker check its caller against the Vault secret `receipt_worker_secret`, which exists, so `RECEIPT_WORKER_SECRET` becomes optional. Without that Edge secret a receipt starts with the next scheduled run, within about a minute.
- `supabase/scripts/setup_receipt_cron.sql` has not been run.
- No real or test payment has been made against the live project after this rollout.

Set these **Edge Function secrets** in Supabase. Use matching keys from the same Razorpay mode and a separate random webhook secret.

```text
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RECEIPT_WORKER_SECRET=...
```

Keep secrets out of Git and frontend environment variables. The public key ID is returned by the authenticated order endpoint. The existing email integration additionally needs its configured BREVO_API_KEY, EMAIL_FROM_ADDRESS, EMAIL_SCHEDULER_SECRET and APP_BASE_URL. Rotate any credentials previously shared in screenshots or chat if they were genuine.

## Deployment checklist

Obtain approval before running production commands. First compare local and remote migration histories and review the dry run. The previously untracked admin activity migration shared a version with the existing Razorpay minimum migration, so its local version was changed to 20270102100000. If either version was already applied remotely, reconcile migration history with the project owner before pushing. Do not blindly repair or rerun migrations.

```powershell
supabase link --project-ref YOUR_PROJECT_REF
supabase migration list
supabase db push --dry-run
# After review and approval
supabase db push
supabase secrets set --env-file .env.edge.local
supabase functions deploy create_razorpay_order
supabase functions deploy verify_razorpay_payment
supabase functions deploy razorpay_webhook --no-verify-jwt
supabase functions deploy generate_payment_receipt --no-verify-jwt
supabase functions deploy get_signed_download_url
supabase functions deploy process_email_outbox
supabase functions deploy submit_payment
supabase functions deploy upload_admin_payment_qr
supabase functions deploy upload_agency_asset
```

The secret file must remain local and ignored. Deploy the migration and functions together during a controlled release. Older Supabase CLI versions may ignore config.jsonc, so the two explicit no-verify-jwt flags are important. The webhook verifies its HMAC and the receipt worker verifies its private scheduler header before doing any work. Customer-facing functions still validate the signed-in user.

In Razorpay Dashboard, add a webhook with URL `https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay_webhook`. Enter the same RAZORPAY_WEBHOOK_SECRET and subscribe to payment.captured, payment.authorized, payment.failed, refund.created, refund.processed and refund.failed. Configure automatic capture in Razorpay for this flow. Use Test Mode credentials and webhook configuration during testing.

Enable pg_cron, pg_net and Vault. Add Vault secrets named project_url (the HTTPS Supabase project URL) and receipt_worker_secret (matching RECEIPT_WORKER_SECRET). Run `supabase/scripts/setup_receipt_cron.sql` in the SQL editor once to retry pending receipts every minute. The capture handler also requests immediate processing. Configure the existing email scheduler using `supabase/scripts/setup_email_cron.sql` and the Vault values described in the email setup guide. Never put secrets in SQL files committed to Git.

The payment-receipts bucket is private. Customers can read only their receipt metadata; admins follow the existing verified-admin read policy. Clients cannot write receipts or access worker leases and snapshots. Signed URLs are issued only after a user-scoped receipt lookup. The worker uses the server role for storage writes. The original receipt remains unchanged after refunds.

## Testing

```powershell
npm ci
npm run lint
npm test
npm run test:payments
npm run build
deno test --no-config --no-lock --node-modules-dir=none supabase/functions/_shared/razorpay.test.ts
deno run --no-config --no-lock --node-modules-dir=none tests/paymentDeno.ts
```

The local PostgreSQL WASM test applies every migration against minimal Supabase auth/storage stubs, then checks ownership, accepted quotation flow, amount validation, duplicate capture, receipt leases and retry, immutable snapshots, refund synchronization and RLS. The PDF test renders and parses a real PDF with a Devanagari name. Deno tests check HMAC signatures and the actual Deno PDF runtime.

After an approved staging deployment, use Razorpay Test Mode to check successful, failed and dismissed checkout, QR expiration, retry, browser refresh/disconnect, duplicate webhooks, private receipt downloads, different customer accounts, email delivery and refund events. Force a receipt-worker failure in staging and verify the scheduled retry. No gateway transactions were made during implementation.

## Limitations

Historical manual records are preserved and manual approval is disabled. Historical gateway payments without a generated receipt are not automatically backfilled. Existing legacy refunds remain available for historical records. Gateway refunds must be initiated through an authorized business workflow or Razorpay Dashboard; this application does not initiate money movement. Partial and full gateway refund status is synchronized, and an existing full-refund workflow is completed only after gateway confirmation. Separate refund acknowledgment PDFs and unconfigured tax fields are not generated. Configured PNG/JPEG logos are embedded; unsupported logo formats use the bundled YatraSetu logo. Real Razorpay, Supabase Storage, scheduler and email delivery still require staging verification.
