-- Forward-only migration: fix doubled stale timeout in claim_email_outbox_batch
-- When a job is claimed, next_retry_at is set to clock_timestamp() + p_stale_minutes.
-- Recovery should therefore check next_retry_at <= clock_timestamp() rather than subtracting p_stale_minutes again.

CREATE OR REPLACE FUNCTION public.claim_email_outbox_batch(
  p_batch_size INTEGER DEFAULT 10,
  p_stale_minutes INTEGER DEFAULT 5
)
RETURNS SETOF public.email_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH eligible AS (
    SELECT eo.id
    FROM public.email_outbox eo
    WHERE (
      eo.status = 'pending' AND eo.next_retry_at <= clock_timestamp()
    ) OR (
      eo.status = 'processing' AND eo.next_retry_at <= clock_timestamp()
    )
    ORDER BY eo.next_retry_at ASC, eo.created_at ASC
    LIMIT GREATEST(1, LEAST(p_batch_size, 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.email_outbox eo
  SET status = 'processing',
      attempt_count = eo.attempt_count + 1,
      next_retry_at = clock_timestamp() + make_interval(mins => p_stale_minutes)
  FROM eligible
  WHERE eo.id = eligible.id
  RETURNING eo.*;
END;
$$;
