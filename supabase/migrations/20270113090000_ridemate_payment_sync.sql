-- RideMate payments: our server asks Razorpay every 5 minutes about open payments and refunds that are due.
-- A webhook in the Razorpay dashboard is therefore no longer needed. Nothing is called while there is nothing to check.
-- The lists are read by sync_ridemate_payments with the service role, which may already read ride_payments.
DO $do$ BEGIN
  IF to_regnamespace('cron') IS NOT NULL AND to_regnamespace('net') IS NOT NULL AND to_regnamespace('vault') IS NOT NULL THEN
    PERFORM cron.schedule('ridemate-payment-sync-every-5-minutes', '*/5 * * * *', $job$
      SELECT net.http_post(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/sync_ridemate_payments',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_scheduler_secret')),
        body := '{}'::jsonb, timeout_milliseconds := 60000)
      WHERE EXISTS (SELECT 1 FROM public.ride_payments WHERE state = 'refund_due' OR (state IN ('creating', 'ready') AND created_at > now() - interval '5 days')) $job$);
  END IF;
END $do$;
