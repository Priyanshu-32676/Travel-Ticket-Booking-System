-- 1. Calls to the map provider by month and type, for RideMate Admin > Map usage. Only reviewers, as before.
CREATE OR REPLACE FUNCTION public.get_geo_usage()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_ride_admin();
  RETURN jsonb_build_object(
    'limit', 2700,
    'paused', EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now()),
    'months', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.month DESC, m.op), '[]'::jsonb) FROM (
      SELECT to_char(day, 'YYYY-MM') AS month, op, sum(provider_calls) AS calls
      FROM private.geo_usage WHERE day >= (date_trunc('month', now() AT TIME ZONE 'UTC') - interval '3 months')::date GROUP BY 1, 2) m),
    'days', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day DESC), '[]'::jsonb) FROM (
      SELECT day, sum(credits) AS credits, sum(provider_calls) AS provider_calls, sum(cache_hits) AS cache_hits,
        sum(limited) AS limited, sum(quota_refused) AS quota_refused, sum(errors) AS errors
      FROM private.geo_usage WHERE day > (now() AT TIME ZONE 'UTC')::date - 7 GROUP BY day) d));
END;
$$;

-- 2. Saved answers of Ola's "basic" routes had wrong distances. Only the cache is emptied; the next request asks again.
DELETE FROM private.geo_cache WHERE op = 'route' AND key LIKE 'ola:%';
