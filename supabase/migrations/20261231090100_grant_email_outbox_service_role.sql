-- 20261231090100_grant_email_outbox_service_role.sql
-- 1. Grant service_role SELECT and UPDATE on public.email_outbox
GRANT SELECT, UPDATE ON TABLE public.email_outbox TO service_role;

-- 2. Quarantine stale processing jobs instead of blindly resending ambiguous deliveries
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
  UPDATE public.email_outbox
  SET status = 'failed',
      last_error = 'STALE_PROCESSING_NEEDS_REVIEW'
  WHERE status = 'processing'
    AND next_retry_at <= clock_timestamp() - make_interval(mins => p_stale_minutes);

  RETURN QUERY
  WITH claimed AS (
    SELECT eo.id
    FROM public.email_outbox eo
    WHERE eo.status = 'pending'
      AND eo.next_retry_at <= clock_timestamp()
    ORDER BY eo.next_retry_at ASC, eo.created_at ASC
    LIMIT GREATEST(1, LEAST(p_batch_size, 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.email_outbox eo
  SET status = 'processing',
      attempt_count = eo.attempt_count + 1,
      next_retry_at = clock_timestamp() + make_interval(mins => p_stale_minutes)
  FROM claimed
  WHERE eo.id = claimed.id
  RETURNING eo.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_email_outbox_batch(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_outbox_batch(INTEGER, INTEGER) TO service_role;
