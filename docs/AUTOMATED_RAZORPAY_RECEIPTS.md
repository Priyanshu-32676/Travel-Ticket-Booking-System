# Automated Razorpay payments and receipts

## Flow

Customers accept a valid INR quotation, then open Razorpay Standard Checkout. The server reserves the order using the database quotation amount. A callback signature or signed webhook triggers a fresh Razorpay payment fetch. Only a matching, captured payment can advance the booking to payment verified. Ticket processing and confirmation remain separate admin actions.

A database transaction records the payment, immutable receipt snapshot, unique receipt number and gateway attempt. The receipt worker renders a private PDF. Its lease and deterministic object path make retries safe. A failed PDF generation never reverses a payment. The customer can see the preparation state and later use a 60-second signed URL. Ready receipts are also queued for the existing Brevo email worker when configured.

Checkout failures and dismissals do not mark bookings paid. An uncertain payment is checked against Razorpay before another checkout is opened. A timed-out order creation is recovered by its server-generated receipt if exactly one matching order is found. An unresolved reservation stays blocked for investigation. Razorpay does not reliably expose a separate QR-expiry callback, so dismissal alone is never treated as proof of expiry.

## Configuration

Use the existing Supabase project.

### Live status (30 December 2026)

Applied to the live project: migrations `20270102100000`, `20270103100000`, `20270105090000` and `20270105100000`, all nine functions in the checklist below, and the scheduled job from `supabase/scripts/setup_receipt_cron.sql`. Each deployed function is a one-line entry file that imports its source from this repository, pinned to a commit: `a1ad626` for `process_email_outbox`, `07c060b` for `generate_payment_receipt`, `63b558b` for the other seven. A later change in the repository reaches the live project only after a new deployment with a new commit.

The receipt worker checks its caller against the Vault secret `receipt_worker_secret`. `RECEIPT_WORKER_SECRET` is optional and not set by this rollout; without it a receipt starts with the next scheduled run, within about a minute.

Checked live: the scheduled job gets HTTP 200, a wrong secret gets 401, unsigned webhooks and signed-out payment calls get 401, and existing row counts are unchanged. Not checked live: a payment, a generated receipt PDF, a receipt email or a refund.

Fixed and deployed on 30 December 2026: `process_email_outbox` now reads ticket files from `confirmed-tickets`, so ticket emails carry the attachment. PDF, JPG, JPEG and PNG files up to 5 MB are attached. Larger files, and WebP files (not in Brevo's list of attachment types), are not attached; the email points to the booking dashboard instead. Not checked live: a ticket email with its attachment.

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
