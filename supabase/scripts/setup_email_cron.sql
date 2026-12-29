-- Secure Supabase Cron + Vault setup for automatic email outbox processing (every minute)
-- Run in Supabase SQL Editor after storing secrets in Vault:
--   SELECT vault.create_secret('https://fzrmbcinmqgiwwjirnax.supabase.co', 'project_url');
--   SELECT vault.create_secret('<YOUR_SERVICE_ROLE_KEY>', 'service_role_key');

SELECT cron.schedule(
  'process-email-outbox-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/process_email_outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);
