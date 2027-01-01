-- Some Edge Functions read columns that were never granted to the server key. The refund pages answered "forbidden",
-- and since the offer, discount and flight columns came, e-mails about a booking would have lost their details.
-- Column by column and only for reading. Browser roles (anon, authenticated) are unchanged.
-- supabase/tests/function_access_pglite.mjs compares the code of the functions with these grants.

-- manage_refund_case, signed_receipt_actions: is the signed-in person a customer or an administrator?
GRANT SELECT (user_id, role) ON public.user_roles TO service_role;
-- process_email_outbox
GRANT SELECT (flight) ON public.bookings TO service_role;
GRANT SELECT (discount, offer) ON public.quotations TO service_role;
-- verify_receipt: looking up a receipt by its number
GRANT SELECT (receipt_number) ON public.payment_receipts TO service_role;
-- upload_agency_asset: a picture for a campaign is for Super Admins
GRANT SELECT (user_id, is_super_admin) ON public.ride_reviewers TO service_role;

-- ridemate_payment: takes back a reservation when no order could be made at Razorpay. Nothing else can be deleted with it.
CREATE FUNCTION public.release_ride_payment(p_payment UUID) RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH gone AS (DELETE FROM public.ride_payments WHERE id = p_payment AND state = 'creating' AND gateway_order_id IS NULL AND gateway_payment_id IS NULL RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM gone);
$$;
REVOKE ALL ON FUNCTION public.release_ride_payment(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_ride_payment(UUID) TO service_role;
