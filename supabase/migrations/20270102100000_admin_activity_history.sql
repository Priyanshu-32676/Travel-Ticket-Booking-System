-- Admin activity is exposed only through this scoped, verified-admin RPC.
-- Direct access to audit_logs remains restricted.
CREATE OR REPLACE FUNCTION public.get_my_admin_activity(
  p_from timestamptz DEFAULT NULL, p_until timestamptz DEFAULT NULL,
  p_offset integer DEFAULT 0, p_limit integer DEFAULT 10
)
RETURNS TABLE(action text, table_name text, created_at timestamptz, total_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT a.action, a.table_name, a.created_at, count(*) OVER ()
    FROM public.audit_logs a
    WHERE a.actor_id = auth.uid()
      AND (p_from IS NULL OR a.created_at >= p_from)
      AND (p_until IS NULL OR a.created_at < p_until)
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT greatest(1, least(coalesce(p_limit, 10), 50))
    OFFSET greatest(0, coalesce(p_offset, 0));
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_admin_activity(timestamptz,timestamptz,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_admin_activity(timestamptz,timestamptz,integer,integer) TO authenticated;
