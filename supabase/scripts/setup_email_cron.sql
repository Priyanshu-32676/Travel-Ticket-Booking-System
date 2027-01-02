-- Secure Supabase Cron + Vault setup for automatic email outbox processing (every minute)
-- Uses dedicated EMAIL_SCHEDULER_SECRET + least-privileged gateway JWT from Vault.

SELECT cron.schedule(
  'process-email-outbox-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/process_email_outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'anon_key'),
      'x-scheduler-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_scheduler_secret')
    ),
    body := '{}'::jsonb
  ) AS request_id;
  $$
);
