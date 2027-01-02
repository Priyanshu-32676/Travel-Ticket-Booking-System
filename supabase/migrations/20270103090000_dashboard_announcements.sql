-- A single announcement shown to all verified customers on their dashboard.
CREATE TABLE public.dashboard_announcement (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  message TEXT CHECK (message IS NULL OR char_length(btrim(message)) BETWEEN 1 AND 280),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.dashboard_announcement (id) VALUES (true);

ALTER TABLE public.dashboard_announcement ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_announcement FROM PUBLIC, anon, authenticated;
GRANT SELECT (message, updated_at) ON public.dashboard_announcement TO authenticated;
CREATE POLICY dashboard_announcement_read ON public.dashboard_announcement
  FOR SELECT TO authenticated
  USING (private.is_authenticated_verified());

CREATE FUNCTION public.set_dashboard_announcement(p_message TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  cleaned TEXT := nullif(btrim(p_message), '');
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE';
  END IF;
  IF cleaned IS NOT NULL AND char_length(cleaned) > 280 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  UPDATE public.dashboard_announcement
    SET message = cleaned, updated_at = now(), updated_by = auth.uid()
    WHERE id = true;
END;
$$;
REVOKE ALL ON FUNCTION public.set_dashboard_announcement(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_dashboard_announcement(TEXT) TO authenticated;
