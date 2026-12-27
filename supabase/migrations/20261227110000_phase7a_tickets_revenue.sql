-- 20261227110000_phase7a_tickets_revenue.sql
-- Phase 7A: Fix multi-ticket revenue aggregation & historical collector attribution

CREATE OR REPLACE FUNCTION public.get_admin_revenue_report(
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_admin_id UUID DEFAULT NULL,
  p_travel_type TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(row_to_json(t))
      FROM (
        SELECT
          b.booking_reference,
          b.travel_type,
          b.passenger_count,
          b.journey_date,
          p.amount AS total_paid,
          p.currency,
          tk.latest_ticket_number AS ticket_number,
          tk.ticket_count,
          tk.total_ticket_cost AS actual_ticket_cost,
          CASE WHEN tk.total_ticket_cost IS NOT NULL THEN p.amount - tk.total_ticket_cost ELSE NULL END AS agency_earning,
          q.collector_admin_id AS collector_admin_id,
          q.collector_account_name AS collector_admin_name
        FROM public.bookings b
        JOIN public.payments p ON p.booking_id = b.id AND p.status = 'verified'
        LEFT JOIN public.quotations q ON q.id = p.quotation_id
        LEFT JOIN LATERAL (
          SELECT
            MAX(ticket_number) AS latest_ticket_number,
            COUNT(*)::integer AS ticket_count,
            CASE
              WHEN COUNT(*) > 0 AND COUNT(*) = COUNT(actual_ticket_cost)
              THEN SUM(actual_ticket_cost)
              ELSE NULL
            END AS total_ticket_cost
          FROM public.tickets
          WHERE booking_id = b.id
        ) tk ON true
        WHERE (p_start_date IS NULL OR b.journey_date >= p_start_date)
          AND (p_end_date IS NULL OR b.journey_date <= p_end_date)
          AND (p_admin_id IS NULL OR q.collector_admin_id = p_admin_id)
          AND (p_travel_type IS NULL OR b.travel_type = p_travel_type)
        ORDER BY b.created_at DESC
        LIMIT GREATEST(1, LEAST(p_limit, 200))
        OFFSET GREATEST(0, p_offset)
      ) t
    ),
    '[]'::jsonb
  );
END;
$$;
