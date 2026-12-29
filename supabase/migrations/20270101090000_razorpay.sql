-- Razorpay orders are reserved before contacting the gateway.
ALTER TABLE public.agency_settings ADD COLUMN razorpay_enabled BOOLEAN NOT NULL DEFAULT false;

-- Gateway quotations can be sent without a personal UPI QR. Keep collector attribution.
CREATE OR REPLACE FUNCTION public.send_quotation(p_quotation_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a UUID := auth.uid();
  q public.quotations%ROWTYPE;
  b public.bookings%ROWTYPE;
  pay public.admin_payment_profiles%ROWTYPE;
  gateway_enabled BOOLEAN;
BEGIN
  IF a IS NULL OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = q.booking_id FOR UPDATE;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id FOR UPDATE;
  IF b.assigned_admin_id IS DISTINCT FROM a THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  IF q.status <> 'draft' OR b.status <> 'under_review' THEN RAISE EXCEPTION 'INVALID_STATUS_TRANSITION'; END IF;
  IF q.valid_until <= clock_timestamp() THEN RAISE EXCEPTION 'QUOTATION_EXPIRED'; END IF;
  SELECT razorpay_enabled INTO gateway_enabled FROM public.agency_settings LIMIT 1;
  SELECT * INTO pay FROM public.admin_payment_profiles WHERE admin_id = a;
  IF NOT (COALESCE(gateway_enabled, false) AND q.currency = 'INR') AND pay.qr_path IS NULL THEN
    RAISE EXCEPTION 'CONFIGURATION_REQUIRED: Admin UPI ID and QR required';
  END IF;
  UPDATE public.quotations SET status = 'sent', collector_admin_id = a,
    collector_account_name = pay.account_holder_name, collector_upi_id = pay.upi_id,
    collector_qr_path = pay.qr_path WHERE id = q.id;
  UPDATE public.bookings SET status = 'quotation_sent' WHERE id = b.id;
  PERFORM private.log_booking_status(b.id, b.status, 'quotation_sent', a, 'Quotation sent');
  PERFORM private.notify_user(b.customer_id, b.id, 'Quotation Received', 'A quotation for ' || b.booking_reference || ' is ready for your review.');
  PERFORM private.log_audit(a, 'SEND_QUOTATION', 'quotations', q.id, jsonb_build_object('booking_id', b.id));
  RETURN jsonb_build_object('quotation_id', q.id, 'booking_id', b.id, 'status', 'quotation_sent');
END;
$$;

CREATE TABLE public.razorpay_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id),
  quotation_id UUID NOT NULL REFERENCES public.quotations(id),
  customer_id UUID NOT NULL REFERENCES public.profiles(id),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL CHECK (currency = 'INR'),
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  state TEXT NOT NULL DEFAULT 'creating' CHECK (state IN ('creating', 'ready', 'captured')),
  payment_id UUID REFERENCES public.payments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.razorpay_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.razorpay_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.razorpay_orders TO service_role;
GRANT SELECT (booking_id, state) ON public.razorpay_orders TO authenticated;
CREATE POLICY razorpay_orders_select_own ON public.razorpay_orders FOR SELECT TO authenticated
  USING (customer_id = auth.uid() AND private.is_customer());

-- Called only by the Edge Function after validating the caller's JWT.
CREATE FUNCTION public.reserve_razorpay_order(p_customer_id UUID, p_booking_id UUID, p_quotation_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  b public.bookings%ROWTYPE;
  q public.quotations%ROWTYPE;
  o public.razorpay_orders%ROWTYPE;
  fresh BOOLEAN := false;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.customer_id IS DISTINCT FROM p_customer_id THEN
    RAISE EXCEPTION 'FORBIDDEN_ROLE';
  END IF;
  IF b.status NOT IN ('quotation_sent', 'payment_pending', 'payment_rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION';
  END IF;
  SELECT * INTO q FROM public.quotations WHERE id = p_quotation_id AND booking_id = b.id;
  IF NOT FOUND OR q.status NOT IN ('sent', 'accepted') OR q.currency <> 'INR' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  IF q.status = 'sent' AND (b.status <> 'quotation_sent' OR q.valid_until <= clock_timestamp()) THEN
    RAISE EXCEPTION 'QUOTATION_EXPIRED';
  END IF;
  IF b.status = 'quotation_sent' AND q.status <> 'sent' THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payments WHERE booking_id = b.id AND status IN ('submitted', 'under_verification', 'verified')) THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_EXISTS';
  END IF;
  SELECT * INTO o FROM public.razorpay_orders WHERE booking_id = b.id;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.agency_settings WHERE razorpay_enabled = true) THEN
      RAISE EXCEPTION 'GATEWAY_NOT_CONFIGURED';
    END IF;
    IF q.status = 'sent' THEN
      UPDATE public.quotations SET status = 'accepted', accepted_at = clock_timestamp() WHERE id = q.id;
      UPDATE public.bookings SET status = 'payment_pending' WHERE id = b.id;
      PERFORM private.log_booking_status(b.id, b.status, 'payment_pending', p_customer_id, 'Quotation accepted at Razorpay checkout');
    END IF;
    INSERT INTO public.razorpay_orders (booking_id, quotation_id, customer_id, amount_paise, currency)
    VALUES (b.id, q.id, p_customer_id, (q.total_amount * 100)::bigint, q.currency) RETURNING * INTO o;
    fresh := true;
  ELSIF o.quotation_id <> q.id THEN
    RAISE EXCEPTION 'ORDER_MISMATCH';
  END IF;
  RETURN to_jsonb(o) || jsonb_build_object('fresh', fresh);
END;
$$;

-- Serialize manual submissions and cancellations with order reservation.
CREATE FUNCTION private.guard_razorpay_booking() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    IF EXISTS (SELECT 1 FROM public.razorpay_orders WHERE booking_id = NEW.booking_id AND state IN ('creating', 'ready'))
       AND NEW.gateway_provider IS DISTINCT FROM 'razorpay' THEN
      RAISE EXCEPTION 'GATEWAY_ORDER_ACTIVE';
    END IF;
  ELSE
    IF NEW.status = 'cancelled' AND EXISTS (
      SELECT 1 FROM public.razorpay_orders WHERE booking_id = NEW.id AND state IN ('creating', 'ready')
    ) THEN
      RAISE EXCEPTION 'GATEWAY_ORDER_ACTIVE';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
ALTER TABLE public.payments ADD COLUMN gateway_provider TEXT CHECK (gateway_provider IS NULL OR gateway_provider = 'razorpay');
CREATE TRIGGER guard_gateway_payment BEFORE INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION private.guard_razorpay_booking();
CREATE TRIGGER guard_gateway_cancel BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW EXECUTE FUNCTION private.guard_razorpay_booking();

CREATE FUNCTION private.guard_razorpay_refund_destination() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.refund_upi_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payments WHERE id = NEW.payment_id AND gateway_provider = 'razorpay'
  ) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Razorpay refunds use the original payment method';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_razorpay_refund_destination() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_gateway_refund_destination BEFORE UPDATE OF refund_upi_id ON public.refunds
FOR EACH ROW EXECUTE FUNCTION private.guard_razorpay_refund_destination();

-- Called only after the Edge Function fetches a captured payment from Razorpay.
CREATE FUNCTION public.capture_razorpay_payment(p_order_id TEXT, p_payment_id TEXT, p_amount_paise BIGINT, p_currency TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o public.razorpay_orders%ROWTYPE;
  b public.bookings%ROWTYPE;
  pid UUID;
BEGIN
  SELECT * INTO o FROM public.razorpay_orders WHERE gateway_order_id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  SELECT * INTO b FROM public.bookings WHERE id = o.booking_id FOR UPDATE;
  SELECT * INTO o FROM public.razorpay_orders WHERE id = o.id FOR UPDATE;
  IF o.amount_paise IS DISTINCT FROM p_amount_paise OR o.currency IS DISTINCT FROM p_currency
     OR p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]+$' THEN
    RAISE EXCEPTION 'PAYMENT_MISMATCH';
  END IF;
  IF o.state = 'captured' THEN
    IF o.gateway_payment_id <> p_payment_id THEN RAISE EXCEPTION 'PAYMENT_MISMATCH'; END IF;
    RETURN jsonb_build_object('status', 'payment_verified', 'payment_id', o.payment_id);
  END IF;
  IF o.state <> 'ready' OR b.status NOT IN ('payment_pending', 'payment_rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payments WHERE booking_id = b.id AND status IN ('submitted', 'under_verification', 'verified')) THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_EXISTS';
  END IF;
  INSERT INTO public.payments (booking_id, quotation_id, customer_id, amount, currency, utr_number, status, verified_at, gateway_provider)
  VALUES (b.id, o.quotation_id, o.customer_id, o.amount_paise::numeric / 100, o.currency, p_payment_id, 'verified', now(), 'razorpay')
  RETURNING id INTO pid;
  UPDATE public.razorpay_orders SET state = 'captured', gateway_payment_id = p_payment_id, payment_id = pid, updated_at = now() WHERE id = o.id;
  UPDATE public.bookings SET status = 'payment_verified' WHERE id = b.id;
  PERFORM private.log_booking_status(b.id, b.status, 'payment_verified', o.customer_id, 'Razorpay payment captured');
  PERFORM private.log_audit(o.customer_id, 'CAPTURE_RAZORPAY_PAYMENT', 'payments', pid, jsonb_build_object('order_id', p_order_id));
  IF b.assigned_admin_id IS NOT NULL THEN
    PERFORM private.notify_user(b.assigned_admin_id, b.id, 'Payment Verified', 'Razorpay payment captured for ' || b.booking_reference);
  END IF;
  PERFORM private.notify_user(b.customer_id, b.id, 'Payment Verified', 'Your Razorpay payment has been verified.');
  RETURN jsonb_build_object('status', 'payment_verified', 'payment_id', pid);
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_razorpay_order(UUID, UUID, UUID), public.capture_razorpay_payment(TEXT, TEXT, BIGINT, TEXT), private.guard_razorpay_booking() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_razorpay_order(UUID, UUID, UUID), public.capture_razorpay_payment(TEXT, TEXT, BIGINT, TEXT) TO service_role;
