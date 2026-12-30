-- Run after enabling pg_cron, pg_net and Vault. Store project_url and
-- receipt_worker_secret in Vault, matching RECEIPT_WORKER_SECRET in Edge secrets.
SELECT cron.schedule(
  'generate-payment-receipts-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/generate_payment_receipt',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-receipt-worker-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'receipt_worker_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
