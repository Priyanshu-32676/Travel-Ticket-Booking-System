-- 20261227054502_baseline_security.sql
-- Enable RLS on all 13 tables and enforce deny-by-default baseline

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.passengers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_invitations ENABLE ROW LEVEL SECURITY;

-- Revoke default public/anon/authenticated privileges on all 13 tables
REVOKE ALL ON TABLE
  public.profiles,
  public.user_roles,
  public.agency_settings,
  public.bookings,
  public.passengers,
  public.quotations,
  public.payments,
  public.payment_receipts,
  public.tickets,
  public.booking_status_history,
  public.notifications,
  public.audit_logs,
  public.admin_invitations
FROM PUBLIC, anon, authenticated;

-- Restrict helper functions
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_booking_reference() FROM PUBLIC, anon, authenticated;
