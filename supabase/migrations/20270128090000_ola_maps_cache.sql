-- Separate Ola Maps answers from the previous provider without deleting existing records.
CREATE OR REPLACE FUNCTION private.geo_key(p_op TEXT, p_request JSONB)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT 'ola:' || p_op || ':' || encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.geo_begin(p_op TEXT, p_request JSONB, p_user_id UUID, p_visitor TEXT, p_credits INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c_day CONSTANT INTEGER := 2700;
  c_visitors_day CONSTANT INTEGER := 1500;
  c_minute CONSTANT INTEGER := 240;
  c_warn CONSTANT INTEGER := 2160;
  v_min TIMESTAMPTZ := date_trunc('minute', now());
  v_day TIMESTAMPTZ := date_trunc('day', now(), 'UTC');
  v_who TEXT := CASE WHEN p_user_id IS NULL THEN 'visitor:' || p_visitor ELSE 'user:' || p_user_id END;
  v_row private.geo_cache%ROWTYPE;
  v_found BOOLEAN;
  v_state TEXT;
  v_n INTEGER;
BEGIN
  IF p_op NOT IN ('autocomplete', 'reverse', 'route') OR p_request IS NULL OR p_visitor IS NULL OR p_credits NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR' USING ERRCODE = 'P0001';
  END IF;
  -- Many people can share one mobile network address, so the network limit is higher than the personal one.
  IF private.geo_take(v_who || ':min', v_min, 1, CASE WHEN p_user_id IS NULL THEN 30 ELSE 40 END) IS NULL
    OR private.geo_take('net:' || p_visitor || ':min', v_min, 1, 120) IS NULL THEN
    PERFORM private.geo_count(p_op, 0, 0, 0, 1, 0, 0);
    RETURN jsonb_build_object('state', 'limited', 'retry_after', greatest(1, ceil(extract(epoch FROM v_min + interval '1 minute' - clock_timestamp())))::integer);
  END IF;

  SELECT * INTO v_row FROM private.geo_cache WHERE key = private.geo_key(p_op, p_request);
  v_found := FOUND;
  IF v_found AND v_row.expires_at > now() THEN
    PERFORM private.geo_count(p_op, 0, 0, 1, 0, 0, 0);
    RETURN jsonb_build_object('state', 'hit', 'payload', v_row.payload);
  END IF;

  IF private.geo_take(v_who || ':day', v_day, p_credits, CASE WHEN p_user_id IS NULL THEN 200 ELSE 400 END) IS NULL
    OR private.geo_take('net:' || p_visitor || ':day', v_day, p_credits, 1000) IS NULL THEN
    v_state := 'limited';
  ELSIF EXISTS (SELECT 1 FROM private.geo_counters WHERE bucket = 'pause' AND window_start > now())
    OR private.geo_take('all:min', v_min, 1, c_minute) IS NULL
    OR (p_user_id IS NULL AND private.geo_take('visitors:day', v_day, p_credits, c_visitors_day) IS NULL) THEN
    v_state := 'quota';
  ELSE
    v_n := private.geo_take('all:day', v_day, p_credits, c_day);
    IF v_n IS NULL THEN v_state := 'quota';
    ELSIF v_n >= c_warn AND v_n - p_credits < c_warn THEN
      PERFORM private.ride_notify(r.user_id, 'GEO_USAGE_HIGH', 'Address search is close to today''s limit',
        v_n || ' of ' || c_day || ' Ola Maps requests are used. Check RideMate Admin > Settings.') FROM public.ride_reviewers r;
    END IF;
  END IF;

  IF v_state IS NULL THEN
    PERFORM private.geo_count(p_op, 1, p_credits, 0, 0, 0, 0);
    RETURN jsonb_build_object('state', 'fetch');
  END IF;
  PERFORM private.geo_count(p_op, 0, 0, 0, (v_state = 'limited')::integer, (v_state = 'quota')::integer, 0);
  -- An older answer is better than none.
  IF v_found THEN RETURN jsonb_build_object('state', 'stale', 'payload', v_row.payload); END IF;
  RETURN jsonb_build_object('state', v_state, 'retry_after', 3600);
END;
$$;
