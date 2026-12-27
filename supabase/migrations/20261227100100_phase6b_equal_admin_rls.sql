-- 20261227100100_phase6b_equal_admin_rls.sql
-- Phase 6B: Equal Administrator Operational Read Scope (isolated for owner approval)

CREATE POLICY bookings_select_all_verified_admin ON public.bookings
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY profiles_select_all_verified_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY passengers_select_all_verified_admin ON public.passengers
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY quotations_select_all_verified_admin ON public.quotations
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY payments_select_all_verified_admin ON public.payments
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY payment_receipts_select_all_verified_admin ON public.payment_receipts
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY tickets_select_all_verified_admin ON public.tickets
  FOR SELECT TO authenticated
  USING (private.is_admin());

CREATE POLICY booking_status_history_select_all_verified_admin ON public.booking_status_history
  FOR SELECT TO authenticated
  USING (private.is_admin());
