-- 20261227062001_rls_policies_and_grants.sql
-- Phase 3: Least-privilege SQL grants and assignment-scoped RLS policies

GRANT SELECT ON TABLE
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
  public.notifications
TO authenticated;

-- Customers/admins may only update full_name and phone on their own profile
GRANT UPDATE (full_name, phone) ON TABLE public.profiles TO authenticated;

-- 1. profiles: own profile OR customer profile of an authorized booking for admin
CREATE POLICY profiles_select_own_or_authorized_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (
    (id = auth.uid() AND private.is_authenticated_verified())
    OR (
      private.is_admin()
      AND EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.customer_id = id
          AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted'))
      )
    )
  );

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND private.is_authenticated_verified())
  WITH CHECK (id = auth.uid() AND private.is_authenticated_verified());

-- 2. user_roles: own role only
CREATE POLICY user_roles_select_own ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND private.is_authenticated_verified());

-- 3. agency_settings: verified authenticated read
CREATE POLICY agency_settings_select_verified ON public.agency_settings
  FOR SELECT TO authenticated
  USING (private.is_authenticated_verified());

-- 4. bookings: own bookings for customer; assigned or unassigned request_submitted for admin
CREATE POLICY bookings_select_own_or_authorized_admin ON public.bookings
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND private.is_customer())
    OR (
      private.is_admin()
      AND (assigned_admin_id = auth.uid() OR (assigned_admin_id IS NULL AND status = 'request_submitted'))
    )
  );

-- 5. passengers: scoped to authorized bookings
CREATE POLICY passengers_select_own_or_authorized_admin ON public.passengers
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (
          (b.customer_id = auth.uid() AND private.is_customer())
          OR (private.is_admin() AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted')))
        )
    )
  );

-- 6. quotations: never expose drafts to customers; scoped to authorized bookings
CREATE POLICY quotations_select_own_or_authorized_admin ON public.quotations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (
          (status <> 'draft' AND b.customer_id = auth.uid() AND private.is_customer())
          OR (private.is_admin() AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted')))
        )
    )
  );

-- 7. payments: scoped to authorized bookings
CREATE POLICY payments_select_own_or_authorized_admin ON public.payments
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND private.is_customer())
    OR (
      private.is_admin()
      AND EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.id = booking_id
          AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted'))
      )
    )
  );

-- 8. payment_receipts: scoped to authorized payments/bookings
CREATE POLICY payment_receipts_select_own_or_authorized_admin ON public.payment_receipts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.payments p
      JOIN public.bookings b ON b.id = p.booking_id
      WHERE p.id = payment_id
        AND (
          (p.customer_id = auth.uid() AND private.is_customer())
          OR (private.is_admin() AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted')))
        )
    )
  );

-- 9. tickets: customer reads own ticket metadata ONLY when booking is confirmed
CREATE POLICY tickets_select_confirmed_own_or_authorized_admin ON public.tickets
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (
          (b.customer_id = auth.uid() AND b.status = 'confirmed' AND private.is_customer())
          OR (private.is_admin() AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted')))
        )
    )
  );

-- 10. booking_status_history: scoped to authorized bookings
CREATE POLICY booking_status_history_select_own_or_authorized_admin ON public.booking_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND (
          (b.customer_id = auth.uid() AND private.is_customer())
          OR (private.is_admin() AND (b.assigned_admin_id = auth.uid() OR (b.assigned_admin_id IS NULL AND b.status = 'request_submitted')))
        )
    )
  );

-- 11. notifications: own notifications only
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND private.is_authenticated_verified());

-- 12. audit_logs: no direct client SELECT/INSERT/UPDATE/DELETE (trusted operations only)
-- 13. admin_invitations: no direct client SELECT/INSERT/UPDATE/DELETE (Edge Functions only)
