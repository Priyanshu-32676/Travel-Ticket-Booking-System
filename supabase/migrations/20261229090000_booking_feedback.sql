-- 20261229090000_booking_feedback.sql
-- GitHub Issue #18: Customer Booking Feedback

CREATE TABLE public.booking_feedback (
  booking_id UUID PRIMARY KEY,
  customer_id UUID NOT NULL,
  rating SMALLINT NULL,
  comment TEXT NULL CHECK (comment IS NULL OR char_length(comment) <= 500),
  skipped BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_booking_feedback_booking_customer
    FOREIGN KEY (booking_id, customer_id) REFERENCES public.bookings(id, customer_id) ON DELETE CASCADE,
  CONSTRAINT chk_booking_feedback_state CHECK (
    (skipped = true AND rating IS NULL AND comment IS NULL)
    OR (skipped = false AND rating BETWEEN 1 AND 5)
  )
);

ALTER TABLE public.booking_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.booking_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.booking_feedback TO authenticated;

CREATE POLICY booking_feedback_select_own_customer ON public.booking_feedback
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() AND private.is_customer());

CREATE POLICY booking_feedback_select_admin ON public.booking_feedback
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE OR REPLACE FUNCTION public.submit_booking_feedback(
  p_booking_id UUID,
  p_rating NUMERIC DEFAULT NULL,
  p_comment TEXT DEFAULT NULL,
  p_skipped BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_b public.bookings%ROWTYPE;
  v_rating SMALLINT;
  v_comment TEXT;
  v_row public.booking_feedback%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT private.is_customer() THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: Verified customer required' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.customer_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Booking does not belong to caller' USING ERRCODE = 'P0001';
  END IF;

  IF v_b.status <> 'confirmed' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: Booking must be confirmed' USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tickets WHERE booking_id = p_booking_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: At least one uploaded ticket is required' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (SELECT 1 FROM public.booking_feedback WHERE booking_id = p_booking_id) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Feedback already submitted for this booking' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(p_skipped, false) THEN
    v_rating := NULL;
    v_comment := NULL;
  ELSE
    IF p_rating IS NULL OR p_rating <> trunc(p_rating) OR p_rating < 1 OR p_rating > 5 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Rating must be an integer between 1 and 5' USING ERRCODE = 'P0001';
    END IF;
    v_rating := p_rating::smallint;
    v_comment := NULLIF(trim(COALESCE(p_comment, '')), '');
    IF v_comment IS NOT NULL AND char_length(v_comment) > 500 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Comment must not exceed 500 characters' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.booking_feedback (booking_id, customer_id, rating, comment, skipped)
  VALUES (p_booking_id, v_user_id, v_rating, v_comment, COALESCE(p_skipped, false))
  RETURNING * INTO v_row;

  PERFORM private.log_audit(v_user_id, 'SUBMIT_BOOKING_FEEDBACK', 'booking_feedback', p_booking_id, jsonb_build_object('skipped', v_row.skipped));

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_booking_feedback(UUID, NUMERIC, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_booking_feedback(UUID, NUMERIC, TEXT, BOOLEAN) TO authenticated;
