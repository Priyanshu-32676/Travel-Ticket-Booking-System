-- Coupons, automatic offers, seasonal campaigns and the public texts of the website.
-- A discount is worked out here and nowhere else. It is taken from the service charge of YatraSetu. Only a coupon with
-- its own budget may go beyond that, and only for trains and flights. A driver's share is never touched.

-- 1. The price of a quotation -------------------------------------------------
ALTER TABLE public.quotations ADD COLUMN discount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0);
ALTER TABLE public.quotations ALTER COLUMN total_amount SET EXPRESSION AS (amount + service_charge - discount);
ALTER TABLE public.quotations ADD CONSTRAINT quotations_total_positive CHECK (amount + service_charge - discount > 0);
-- For a ride the platform fee is stored after the discount, so every total that is added up stays right.
ALTER TABLE public.ride_bookings ADD COLUMN discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0);

-- 2. Tables. Nobody reads or writes them directly ------------------------------
CREATE TABLE public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4,20}$'),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 3 AND 80),
  terms TEXT CHECK (length(terms) <= 600),
  kind TEXT NOT NULL CHECK (kind IN ('fixed', 'percent')),
  value_paise INTEGER CHECK (value_paise BETWEEN 100 AND 10000000),
  percent NUMERIC(5,2) CHECK (percent > 0 AND percent <= 100),
  max_discount_paise INTEGER CHECK (max_discount_paise >= 100),
  min_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_amount_paise >= 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  max_uses INTEGER CHECK (max_uses > 0),
  max_uses_each INTEGER NOT NULL DEFAULT 1 CHECK (max_uses_each BETWEEN 1 AND 100),
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'first_booking', 'new', 'existing', 'student', 'selected')),
  services TEXT[] NOT NULL CHECK (services <@ ARRAY['Train', 'Flight', 'RideMate'] AND cardinality(services) > 0),
  route_from TEXT CHECK (length(route_from) BETWEEN 2 AND 80),
  route_to TEXT CHECK (length(route_to) BETWEEN 2 AND 80),
  funding TEXT NOT NULL DEFAULT 'fee' CHECK (funding IN ('fee', 'budget')),
  budget_paise BIGINT CHECK (budget_paise > 0),
  is_public BOOLEAN NOT NULL DEFAULT true,
  is_automatic BOOLEAN NOT NULL DEFAULT false,
  can_combine BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (CASE kind WHEN 'fixed' THEN value_paise IS NOT NULL AND percent IS NULL ELSE percent IS NOT NULL AND value_paise IS NULL END),
  CHECK (funding = 'fee' OR budget_paise IS NOT NULL)
);
CREATE TABLE public.coupon_people (
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (coupon_id, user_id)
);
CREATE INDEX coupon_people_user ON public.coupon_people (user_id);
CREATE TABLE public.coupon_uses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  booking_id UUID NOT NULL, -- of bookings or ride_bookings
  service TEXT NOT NULL CHECK (service IN ('Train', 'Flight', 'Bus', 'RideMate')),
  discount_paise INTEGER NOT NULL CHECK (discount_paise > 0),
  over_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (over_fee_paise >= 0 AND over_fee_paise <= discount_paise), -- paid from the budget
  -- held: on a price nobody has started to pay. locked: the payment page is open. used: paid. released: not used in the end.
  state TEXT NOT NULL DEFAULT 'held' CHECK (state IN ('held', 'locked', 'used', 'released', 'refunded')),
  automatic BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX coupon_uses_live ON public.coupon_uses (booking_id, coupon_id) WHERE state IN ('held', 'locked', 'used');
CREATE INDEX coupon_uses_coupon ON public.coupon_uses (coupon_id, state);
CREATE INDEX coupon_uses_user ON public.coupon_uses (user_id);
CREATE TABLE public.coupon_misses (user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX coupon_misses_user ON public.coupon_misses (user_id, at);

CREATE TABLE public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  theme TEXT NOT NULL CHECK (theme IN ('new_year', 'holi', 'diwali', 'independence', 'student', 'weekend', 'summer', 'custom')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 60),
  subtitle TEXT CHECK (length(subtitle) <= 140),
  image_wide TEXT CHECK (image_wide ~ '^campaign/[0-9a-f-]{36}\.(png|jpeg|webp)$'),
  image_phone TEXT CHECK (image_phone ~ '^campaign/[0-9a-f-]{36}\.(png|jpeg|webp)$'),
  coupon_id UUID REFERENCES public.coupons(id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  button TEXT NOT NULL DEFAULT 'See offers' CHECK (length(button) BETWEEN 2 AND 30),
  link TEXT NOT NULL DEFAULT '/offers' CHECK (link ~ '^/([A-Za-z0-9][A-Za-z0-9/_?=&-]{0,150})?$'),
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 100),
  services TEXT[] NOT NULL DEFAULT ARRAY['Train', 'Flight', 'RideMate'] CHECK (services <@ ARRAY['Train', 'Flight', 'RideMate'] AND cardinality(services) > 0),
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
INSERT INTO public.campaigns (theme, title, subtitle, starts_at, ends_at, button, link, priority)
VALUES ('new_year', 'New Year. New Journeys.', 'Start 2027 with smarter travel.', '2027-01-01 00:00+05:30', '2027-01-31 23:59+05:30', 'Plan a journey', '/services', 10);

CREATE TABLE public.site_settings (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  data JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) < 8000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.site_settings DEFAULT VALUES;

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['coupons', 'coupon_people', 'coupon_uses', 'coupon_misses', 'campaigns', 'site_settings'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $$;

-- 3. What a coupon is worth -----------------------------------------------------
-- A coupon that is paid from the fee takes its percentage from the fee, one with a budget from the whole price.
CREATE FUNCTION private.coupon_worth(c public.coupons, p_service TEXT, p_total BIGINT, p_fee BIGINT) RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT greatest(0, least(
    CASE c.kind WHEN 'fixed' THEN c.value_paise ELSE floor(CASE WHEN c.funding = 'budget' AND p_service <> 'RideMate' THEN p_total ELSE p_fee END * c.percent / 100) END,
    c.max_discount_paise,
    CASE WHEN c.funding = 'budget' AND p_service <> 'RideMate' THEN p_total ELSE p_fee END,
    p_total - 100))::integer; -- one rupee is the smallest payment
$$;

CREATE FUNCTION private.has_paid_trip(p_user UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.payments WHERE customer_id = p_user AND status = 'verified' AND gateway_refund_state IS DISTINCT FROM 'refunded')
    OR EXISTS (SELECT 1 FROM public.ride_payments WHERE passenger_id = p_user AND gateway_payment_id IS NOT NULL AND state <> 'refunded' AND mode = 'live');
$$;

-- Why this coupon cannot be used, or NULL. p_booking NULL: the offers page, before there is a booking.
CREATE FUNCTION private.coupon_problem(c public.coupons, p_user UUID, p_booking UUID, p_service TEXT, p_from TEXT, p_to TEXT, p_total BIGINT, p_worth INTEGER)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_all BIGINT; v_mine BIGINT; v_spent BIGINT;
BEGIN
  IF NOT c.is_active OR c.ends_at <= now() THEN RETURN 'This coupon has ended.'; END IF;
  IF c.starts_at > now() THEN RETURN 'This coupon has not started yet.'; END IF;
  IF c.audience = 'selected' AND NOT EXISTS (SELECT 1 FROM public.coupon_people WHERE coupon_id = c.id AND user_id = p_user) THEN RETURN 'This coupon is not for your account.'; END IF;
  IF c.audience IN ('first_booking', 'new') AND private.has_paid_trip(p_user) THEN RETURN 'This coupon is for a first booking only.'; END IF;
  IF c.audience = 'new' AND (SELECT created_at FROM auth.users WHERE id = p_user) < now() - interval '30 days' THEN RETURN 'This coupon is for accounts from the last 30 days.'; END IF;
  IF c.audience = 'existing' AND NOT private.has_paid_trip(p_user) THEN RETURN 'This coupon is for customers who have travelled with us before.'; END IF;
  IF c.audience = 'student' AND NOT private.ride_student_ready(p_user) THEN RETURN 'This coupon is for students who are verified in RideMate.'; END IF;
  SELECT count(*), count(*) FILTER (WHERE user_id = p_user), coalesce(sum(discount_paise), 0) INTO v_all, v_mine, v_spent
    FROM public.coupon_uses WHERE coupon_id = c.id AND state IN ('held', 'locked', 'used') AND booking_id IS DISTINCT FROM p_booking;
  IF v_mine >= c.max_uses_each THEN RETURN 'You have already used this coupon.'; END IF;
  IF v_all >= c.max_uses OR v_spent + greatest(coalesce(p_worth, 1), 1) > c.budget_paise THEN RETURN 'This coupon is fully used.'; END IF;
  IF p_booking IS NULL THEN RETURN NULL; END IF;
  IF NOT p_service = ANY (c.services) THEN RETURN 'This coupon is not for this kind of booking.'; END IF;
  IF (c.route_from IS NOT NULL AND position(lower(c.route_from) IN lower(p_from)) = 0) OR (c.route_to IS NOT NULL AND position(lower(c.route_to) IN lower(p_to)) = 0) THEN RETURN 'This coupon is for another route.'; END IF;
  IF p_total < c.min_amount_paise THEN RETURN 'This coupon needs a booking of ' || private.rupees_text(c.min_amount_paise::bigint) || ' or more.'; END IF;
  IF coalesce(p_worth, 0) <= 0 THEN RETURN 'There is no service fee left that this coupon could lower.'; END IF;
  RETURN NULL;
END $$;

-- One booking of either kind, before any discount. Locks it, so two requests cannot change the price at the same time.
CREATE FUNCTION private.coupon_booking(p_booking UUID, OUT owner UUID, OUT service TEXT, OUT src TEXT, OUT dst TEXT, OUT total BIGINT, OUT fee BIGINT, OUT quotation UUID, OUT problem TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.bookings%ROWTYPE; q public.quotations%ROWTYPE; r public.ride_bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = p_booking FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO q FROM public.quotations WHERE booking_id = b.id AND status IN ('sent', 'accepted') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    owner := b.customer_id; service := b.travel_type; src := b.source; dst := b.destination; quotation := q.id;
    total := ((q.amount + q.service_charge) * 100)::bigint; fee := (q.service_charge * 100)::bigint;
    IF q.id IS NULL OR q.valid_until <= clock_timestamp() OR b.status NOT IN ('quotation_sent', 'payment_pending', 'payment_rejected') THEN problem := 'There is no open price for this booking.';
    ELSIF EXISTS (SELECT 1 FROM public.razorpay_orders WHERE booking_id = b.id) OR EXISTS (SELECT 1 FROM public.payments WHERE booking_id = b.id AND status <> 'rejected') THEN
      problem := 'The payment for this price has already started, so the discount can no longer change.';
    END IF;
    RETURN;
  END IF;
  SELECT * INTO r FROM public.ride_bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  owner := r.passenger_id; service := 'RideMate'; src := r.pickup_name; dst := r.drop_name;
  fee := r.platform_fee_paise + r.discount_paise; total := r.contribution_paise + fee + r.transaction_fee_paise + r.tax_paise;
  IF EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = r.id) THEN problem := 'The payment for this price has already started, so the discount can no longer change.';
  ELSIF r.contribution_paise = 0 OR NOT (CASE r.payment_timing WHEN 'before' THEN r.status IN ('CONFIRMED', 'DRIVER_ARRIVED') ELSE r.status = 'COMPLETED' END) THEN problem := 'You can use a coupon when you pay for the ride.';
  END IF;
END $$;

-- Writes the discounts of a booking into its price.
CREATE FUNCTION private.write_discount(p_booking UUID) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_paise INTEGER := (SELECT coalesce(sum(discount_paise), 0) FROM public.coupon_uses WHERE booking_id = p_booking AND state IN ('held', 'locked', 'used'));
BEGIN
  UPDATE public.quotations SET discount = v_paise::numeric / 100 WHERE booking_id = p_booking AND status IN ('sent', 'accepted');
  UPDATE public.ride_bookings b SET platform_fee_paise = b.platform_fee_paise + b.discount_paise - v_paise, discount_paise = v_paise,
      tax_paise = CASE WHEN r.fee_tax_percent > 0 THEN round((b.platform_fee_paise + b.discount_paise - v_paise + b.transaction_fee_paise) * r.fee_tax_percent / 100)::integer ELSE b.tax_paise END
    FROM public.rides r WHERE b.id = p_booking AND r.id = b.ride_id AND b.discount_paise <> v_paise;
  RETURN v_paise;
END $$;

-- 4. Using a coupon --------------------------------------------------------------
CREATE FUNCTION public.apply_coupon(p_booking_id UUID, p_code TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := auth.uid(); t RECORD; c public.coupons%ROWTYPE; v_worth INTEGER; v_other INTEGER := 0; v_keep BOOLEAN; v_why TEXT; v_code TEXT := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
BEGIN
  IF v_me IS NULL OR NOT coalesce(private.is_authenticated_verified(), false) THEN RAISE EXCEPTION 'AUTH_REQUIRED: Sign in first' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO t FROM private.coupon_booking(p_booking_id);
  IF t.owner IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF t.problem IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', t.problem); END IF;
  IF (SELECT count(*) FROM public.coupon_misses WHERE user_id = v_me AND at > now() - interval '1 hour') >= 15 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Too many codes were tried. Please wait an hour.');
  END IF;
  -- The lock on the coupon makes the limits hold when many people use it in the same second.
  SELECT * INTO c FROM public.coupons WHERE code = left(v_code, 20) FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.coupon_misses (user_id) VALUES (v_me);
    RETURN jsonb_build_object('ok', false, 'error', 'We do not know this code. Check the spelling.');
  END IF;
  -- One coupon for a booking. Two only if both were made to be combined.
  v_keep := c.can_combine AND NOT EXISTS (SELECT 1 FROM public.coupon_uses u JOIN public.coupons o ON o.id = u.coupon_id WHERE u.booking_id = p_booking_id AND u.state = 'held' AND u.coupon_id <> c.id AND NOT o.can_combine)
    AND (SELECT count(*) FROM public.coupon_uses WHERE booking_id = p_booking_id AND state = 'held' AND coupon_id <> c.id) < 2;
  IF v_keep THEN SELECT coalesce(sum(discount_paise), 0) INTO v_other FROM public.coupon_uses WHERE booking_id = p_booking_id AND state = 'held' AND coupon_id <> c.id; END IF;
  v_worth := private.coupon_worth(c, t.service, t.total - v_other, greatest(0, t.fee - v_other));
  v_why := private.coupon_problem(c, v_me, p_booking_id, t.service, t.src, t.dst, t.total, v_worth);
  IF v_why IS NOT NULL THEN
    INSERT INTO public.coupon_misses (user_id) VALUES (v_me);
    RETURN jsonb_build_object('ok', false, 'error', v_why);
  END IF;
  UPDATE public.coupon_uses SET state = 'released', updated_at = now() WHERE booking_id = p_booking_id AND state = 'held' AND (coupon_id = c.id OR NOT v_keep);
  INSERT INTO public.coupon_uses (coupon_id, user_id, booking_id, service, discount_paise, over_fee_paise)
    VALUES (c.id, v_me, p_booking_id, t.service, v_worth, greatest(0, v_worth - greatest(0, t.fee - v_other)));
  RETURN jsonb_build_object('ok', true, 'code', c.code, 'discount_paise', private.write_discount(p_booking_id));
END $$;

CREATE FUNCTION public.remove_coupon(p_booking_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t RECORD;
BEGIN
  SELECT * INTO t FROM private.coupon_booking(p_booking_id);
  IF auth.uid() IS NULL OR t.owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF t.problem IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', t.problem); END IF;
  UPDATE public.coupon_uses SET state = 'released', updated_at = now() WHERE booking_id = p_booking_id AND state = 'held';
  RETURN jsonb_build_object('ok', true, 'discount_paise', private.write_discount(p_booking_id));
END $$;

-- The best automatic offer for a price that has just been made. A mistake here must never stop a quotation or a ride.
CREATE FUNCTION private.take_automatic_offer(p_user UUID, p_booking UUID, p_service TEXT, p_from TEXT, p_to TEXT, p_total BIGINT, p_fee BIGINT) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.coupons%ROWTYPE; v_worth INTEGER;
BEGIN
  SELECT o.* INTO c FROM public.coupons o WHERE o.is_automatic AND o.is_active AND now() BETWEEN o.starts_at AND o.ends_at AND p_service = ANY (o.services)
      AND private.coupon_problem(o, p_user, p_booking, p_service, p_from, p_to, p_total, private.coupon_worth(o, p_service, p_total, p_fee)) IS NULL
    ORDER BY private.coupon_worth(o, p_service, p_total, p_fee) DESC, o.ends_at, o.id LIMIT 1;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT * INTO c FROM public.coupons WHERE id = c.id FOR UPDATE;
  v_worth := private.coupon_worth(c, p_service, p_total, p_fee);
  IF private.coupon_problem(c, p_user, p_booking, p_service, p_from, p_to, p_total, v_worth) IS NOT NULL THEN RETURN 0; END IF;
  INSERT INTO public.coupon_uses (coupon_id, user_id, booking_id, service, discount_paise, over_fee_paise, automatic) VALUES (c.id, p_user, p_booking, p_service, v_worth, greatest(0, v_worth - p_fee), true);
  RETURN v_worth;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'automatic offer skipped: %', SQLERRM;
  RETURN 0;
END $$;
CREATE FUNCTION private.offer_on_quotation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = NEW.booking_id;
  NEW.discount := private.take_automatic_offer(b.customer_id, b.id, b.travel_type, b.source, b.destination, ((NEW.amount + NEW.service_charge) * 100)::bigint, (NEW.service_charge * 100)::bigint)::numeric / 100;
  RETURN NEW;
END $$;
CREATE TRIGGER offer_on_quotation BEFORE UPDATE OF status ON public.quotations FOR EACH ROW WHEN (NEW.status = 'sent' AND OLD.status = 'draft') EXECUTE FUNCTION private.offer_on_quotation();
-- After ride_booking_final (which works out the final share) and before the notice with the total is sent.
CREATE FUNCTION private.offer_on_ride() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_paise INTEGER; v_tax NUMERIC;
BEGIN
  IF NEW.discount_paise > 0 OR EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id) THEN RETURN NEW; END IF;
  v_paise := private.take_automatic_offer(NEW.passenger_id, NEW.id, 'RideMate', NEW.pickup_name, NEW.drop_name, (NEW.contribution_paise + NEW.platform_fee_paise + NEW.transaction_fee_paise + NEW.tax_paise)::bigint, NEW.platform_fee_paise::bigint);
  IF v_paise > 0 THEN
    SELECT fee_tax_percent INTO v_tax FROM public.rides WHERE id = NEW.ride_id;
    NEW.discount_paise := v_paise; NEW.platform_fee_paise := NEW.platform_fee_paise - v_paise;
    IF v_tax > 0 THEN NEW.tax_paise := round((NEW.platform_fee_paise + NEW.transaction_fee_paise) * v_tax / 100)::integer; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ride_booking_offer BEFORE UPDATE OF status ON public.ride_bookings FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.contribution_paise > 0 AND NEW.status = CASE NEW.payment_timing WHEN 'before' THEN 'CONFIRMED' ELSE 'COMPLETED' END) EXECUTE FUNCTION private.offer_on_ride();

-- 5. From the payment page to the end ---------------------------------------------
-- The discount is fixed when the payment starts. A coupon that was paused in the meantime is refused here.
CREATE FUNCTION private.lock_discount() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.coupon_uses u JOIN public.coupons c ON c.id = u.coupon_id WHERE u.booking_id = NEW.booking_id AND u.state = 'held' AND (NOT c.is_active OR c.ends_at <= now())) THEN
    RAISE EXCEPTION 'COUPON_NOT_VALID: This coupon has ended. Remove it to continue' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.coupon_uses SET state = 'locked', updated_at = now() WHERE booking_id = NEW.booking_id AND state = 'held';
  RETURN NEW;
END $$;
CREATE TRIGGER lock_discount BEFORE INSERT ON public.razorpay_orders FOR EACH ROW EXECUTE FUNCTION private.lock_discount();
CREATE TRIGGER lock_discount BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION private.lock_discount();
CREATE TRIGGER lock_discount BEFORE INSERT ON public.ride_payments FOR EACH ROW EXECUTE FUNCTION private.lock_discount();

CREATE FUNCTION private.finish_discount() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v JSONB := to_jsonb(NEW); v_paid BOOLEAN; v_back BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN v_paid := v->>'status' = 'verified'; v_back := v->>'gateway_refund_state' = 'refunded';
  ELSE v_paid := v->>'gateway_payment_id' IS NOT NULL; v_back := v->>'state' = 'refunded'; END IF;
  IF v_back THEN UPDATE public.coupon_uses SET state = 'refunded', updated_at = now() WHERE booking_id = NEW.booking_id AND state IN ('locked', 'used');
  ELSIF v_paid THEN UPDATE public.coupon_uses SET state = 'used', updated_at = now() WHERE booking_id = NEW.booking_id AND state = 'locked'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER finish_discount AFTER INSERT OR UPDATE OF status, gateway_refund_state ON public.payments FOR EACH ROW EXECUTE FUNCTION private.finish_discount();
CREATE TRIGGER finish_discount AFTER UPDATE OF gateway_payment_id, state ON public.ride_payments FOR EACH ROW EXECUTE FUNCTION private.finish_discount();

-- A price that is gone, or a booking that ends unpaid, gives the coupon back. A full refund does too.
CREATE FUNCTION private.release_discount() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'quotations' THEN UPDATE public.coupon_uses SET state = 'released', updated_at = now() WHERE booking_id = NEW.booking_id AND state = 'held';
  ELSIF TG_TABLE_NAME = 'bookings' THEN
    IF NEW.status = 'refunded' THEN UPDATE public.coupon_uses SET state = 'refunded', updated_at = now() WHERE booking_id = NEW.id AND state IN ('locked', 'used');
    ELSIF NOT EXISTS (SELECT 1 FROM public.payments WHERE booking_id = NEW.id AND status = 'verified') THEN UPDATE public.coupon_uses SET state = 'released', updated_at = now() WHERE booking_id = NEW.id AND state IN ('held', 'locked'); END IF;
  ELSE
    UPDATE public.coupon_uses SET state = 'released', updated_at = now() WHERE booking_id = NEW.id AND state IN ('held', 'locked') AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id AND gateway_payment_id IS NOT NULL);
    IF FOUND AND NOT EXISTS (SELECT 1 FROM public.ride_payments WHERE booking_id = NEW.id) THEN PERFORM private.write_discount(NEW.id); END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER release_discount AFTER UPDATE OF status ON public.quotations FOR EACH ROW WHEN (NEW.status IN ('expired', 'rejected') AND OLD.status IN ('sent', 'accepted')) EXECUTE FUNCTION private.release_discount();
CREATE TRIGGER release_discount AFTER UPDATE OF status ON public.bookings FOR EACH ROW WHEN (NEW.status IN ('cancelled', 'refunded') AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION private.release_discount();
CREATE TRIGGER release_discount AFTER UPDATE OF status ON public.ride_bookings FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('CANCELLED_BY_DRIVER', 'CANCELLED_BY_PASSENGER', 'NO_SHOW', 'EXPIRED', 'REJECTED')) EXECUTE FUNCTION private.release_discount();

-- 6. What customers see --------------------------------------------------------------
CREATE FUNCTION private.coupon_card(c public.coupons) RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object('code', c.code, 'name', c.name, 'terms', c.terms, 'kind', c.kind, 'value_paise', c.value_paise, 'percent', c.percent, 'max_discount_paise', c.max_discount_paise, 'min_amount_paise', c.min_amount_paise,
    'ends_at', c.ends_at, 'audience', c.audience, 'services', c.services, 'route_from', c.route_from, 'route_to', c.route_to, 'of_total', c.funding = 'budget', 'automatic', c.is_automatic, 'each', c.max_uses_each);
$$;
-- Public offers, and the private ones that were made for the person who asks. "problem" says why one cannot be used by them.
CREATE FUNCTION public.get_offers() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(private.coupon_card(c) || jsonb_build_object('problem', CASE WHEN auth.uid() IS NOT NULL THEN private.coupon_problem(c, auth.uid(), NULL, NULL, NULL, NULL, NULL, NULL) END) ORDER BY c.ends_at, c.code), '[]'::jsonb)
  FROM (SELECT * FROM public.coupons o WHERE o.is_active AND now() BETWEEN o.starts_at AND o.ends_at
    AND CASE WHEN o.audience = 'selected' THEN EXISTS (SELECT 1 FROM public.coupon_people WHERE coupon_id = o.id AND user_id = auth.uid()) ELSE o.is_public END ORDER BY o.ends_at LIMIT 50) x JOIN public.coupons c ON c.id = x.id;
$$;
CREATE FUNCTION public.get_booking_offers(p_booking_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t RECORD; v_offers JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO t FROM private.coupon_booking(p_booking_id);
  IF auth.uid() IS NULL OR t.owner IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'NOT_FOUND: Booking not found' USING ERRCODE = 'P0001'; END IF;
  IF t.problem IS NULL THEN
    SELECT coalesce(jsonb_agg(private.coupon_card(c) || jsonb_build_object('discount_paise', private.coupon_worth(c, t.service, t.total, t.fee)) ORDER BY private.coupon_worth(c, t.service, t.total, t.fee) DESC, c.ends_at), '[]'::jsonb) INTO v_offers
    FROM public.coupons c WHERE c.is_active AND now() BETWEEN c.starts_at AND c.ends_at AND t.service = ANY (c.services)
      AND CASE WHEN c.audience = 'selected' THEN EXISTS (SELECT 1 FROM public.coupon_people WHERE coupon_id = c.id AND user_id = t.owner) ELSE c.is_public END
      AND private.coupon_problem(c, t.owner, p_booking_id, t.service, t.src, t.dst, t.total, private.coupon_worth(c, t.service, t.total, t.fee)) IS NULL;
  END IF;
  RETURN jsonb_build_object('open', t.problem IS NULL, 'why', t.problem, 'total_paise', t.total, 'fee_paise', t.fee, 'offers', v_offers,
    'applied', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'discount_paise', u.discount_paise, 'automatic', u.automatic, 'state', u.state,
        'ended', u.state = 'held' AND (NOT c.is_active OR c.ends_at <= now())) ORDER BY u.created_at), '[]'::jsonb)
      FROM public.coupon_uses u JOIN public.coupons c ON c.id = u.coupon_id WHERE u.booking_id = p_booking_id AND u.state IN ('held', 'locked', 'used')));
END $$;

-- The website asks for this once when it opens. Campaigns and texts come with the same answer.
CREATE OR REPLACE FUNCTION public.get_public_agency_info() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object(
      'agency_name', agency_name, 'phone', phone, 'email', email, 'address', address, 'logo_path', logo_path,
      'tatkal_customer_cutoff_label', tatkal_customer_cutoff_label, 'tatkal_max_passengers', tatkal_max_passengers,
      'terms_and_conditions', terms_and_conditions, 'privacy_policy', privacy_policy, 'refund_policy', refund_policy,
      'payment_instructions', payment_instructions, 'bus_enabled', bus_bookings_enabled,
      'site', (SELECT data FROM public.site_settings),
      'campaigns', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'theme', c.theme, 'title', c.title, 'subtitle', c.subtitle, 'image_wide', c.image_wide, 'image_phone', c.image_phone, 'button', c.button, 'link', c.link,
            'services', c.services, 'ends_at', c.ends_at, 'code', k.code) ORDER BY c.priority DESC, c.ends_at), '[]'::jsonb)
          FROM (SELECT * FROM public.campaigns WHERE is_active AND now() BETWEEN starts_at AND ends_at ORDER BY priority DESC, ends_at LIMIT 5) c
          LEFT JOIN public.coupons k ON k.id = c.coupon_id AND k.is_active AND k.is_public AND now() BETWEEN k.starts_at AND k.ends_at))
    FROM public.agency_settings LIMIT 1), '{}'::jsonb);
$$;

-- 7. Super Admin --------------------------------------------------------------------
CREATE FUNCTION private.need_admin() RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT coalesce(private.is_admin(), false) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE: Verified admin required' USING ERRCODE = 'P0001'; END IF;
  RETURN auth.uid();
END $$;
CREATE FUNCTION public.save_coupon(p JSONB) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v_id UUID := nullif(p->>'id', '')::uuid; c public.coupons%ROWTYPE; v_old JSONB; v_unknown TEXT[] := '{}'; v_mails TEXT[];
BEGIN
  PERFORM private.need_identity();
  IF v_id IS NOT NULL THEN
    SELECT * INTO c FROM public.coupons WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Coupon not found' USING ERRCODE = 'P0001'; END IF;
    v_old := to_jsonb(c);
    -- A code that somebody has used keeps its name, so old receipts and reports stay readable.
    IF upper(trim(p->>'code')) <> c.code AND EXISTS (SELECT 1 FROM public.coupon_uses WHERE coupon_id = c.id) THEN RAISE EXCEPTION 'INVALID_COUPON: This code was already used. Make a new coupon for another code' USING ERRCODE = 'P0001'; END IF;
  END IF;
  c.code := upper(trim(p->>'code')); c.name := trim(p->>'name'); c.terms := nullif(trim(p->>'terms'), ''); c.kind := p->>'kind';
  c.value_paise := CASE c.kind WHEN 'fixed' THEN (p->>'value_paise')::integer END; c.percent := CASE c.kind WHEN 'percent' THEN (p->>'percent')::numeric END;
  c.max_discount_paise := (p->>'max_discount_paise')::integer; c.min_amount_paise := coalesce((p->>'min_amount_paise')::integer, 0);
  c.starts_at := coalesce((p->>'starts_at')::timestamptz, now()); c.ends_at := (p->>'ends_at')::timestamptz;
  c.max_uses := (p->>'max_uses')::integer; c.max_uses_each := coalesce((p->>'max_uses_each')::integer, 1); c.audience := coalesce(p->>'audience', 'all');
  c.services := ARRAY(SELECT jsonb_array_elements_text(coalesce(p->'services', '[]'::jsonb))); c.route_from := nullif(trim(p->>'route_from'), ''); c.route_to := nullif(trim(p->>'route_to'), '');
  c.funding := coalesce(p->>'funding', 'fee'); c.budget_paise := (p->>'budget_paise')::bigint;
  c.is_public := coalesce((p->>'is_public')::boolean, true); c.is_automatic := coalesce((p->>'is_automatic')::boolean, false); c.can_combine := coalesce((p->>'can_combine')::boolean, false); c.is_active := coalesce((p->>'is_active')::boolean, false);
  IF coalesce(c.name, '') ~ '[<>]' OR coalesce(c.terms, '') ~ '[<>]' THEN RAISE EXCEPTION 'INVALID_COUPON: Use plain text without < or >' USING ERRCODE = 'P0001'; END IF;
  IF c.funding = 'budget' AND c.budget_paise IS NULL THEN RAISE EXCEPTION 'INVALID_COUPON: A discount beyond the service fee needs a budget' USING ERRCODE = 'P0001'; END IF;
  IF c.kind = 'percent' AND c.funding = 'budget' AND c.max_discount_paise IS NULL THEN RAISE EXCEPTION 'INVALID_COUPON: Set the largest discount for one booking' USING ERRCODE = 'P0001'; END IF;
  IF c.is_active AND c.ends_at <= now() THEN RAISE EXCEPTION 'INVALID_COUPON: The end date is over' USING ERRCODE = 'P0001'; END IF;
  BEGIN
    IF v_id IS NULL THEN
      INSERT INTO public.coupons (code, name, terms, kind, value_paise, percent, max_discount_paise, min_amount_paise, starts_at, ends_at, max_uses, max_uses_each, audience, services, route_from, route_to, funding, budget_paise, is_public, is_automatic, can_combine, is_active, created_by)
      VALUES (c.code, c.name, c.terms, c.kind, c.value_paise, c.percent, c.max_discount_paise, c.min_amount_paise, c.starts_at, c.ends_at, c.max_uses, c.max_uses_each, c.audience, c.services, c.route_from, c.route_to, c.funding, c.budget_paise, c.is_public, c.is_automatic, c.can_combine, c.is_active, v_me)
      RETURNING id INTO v_id;
    ELSE
      UPDATE public.coupons SET code = c.code, name = c.name, terms = c.terms, kind = c.kind, value_paise = c.value_paise, percent = c.percent, max_discount_paise = c.max_discount_paise, min_amount_paise = c.min_amount_paise, starts_at = c.starts_at, ends_at = c.ends_at,
        max_uses = c.max_uses, max_uses_each = c.max_uses_each, audience = c.audience, services = c.services, route_from = c.route_from, route_to = c.route_to, funding = c.funding, budget_paise = c.budget_paise, is_public = c.is_public, is_automatic = c.is_automatic,
        can_combine = c.can_combine, is_active = c.is_active, updated_at = now() WHERE id = v_id;
    END IF;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'INVALID_COUPON: This code exists already' USING ERRCODE = 'P0001';
    WHEN check_violation OR not_null_violation THEN RAISE EXCEPTION 'INVALID_COUPON: Check the code (4 to 20 letters and digits), the amounts, the dates and the services' USING ERRCODE = 'P0001';
  END;
  IF c.audience = 'selected' AND p ? 'people' THEN
    v_mails := ARRAY(SELECT DISTINCT lower(trim(m)) FROM jsonb_array_elements_text(p->'people') m WHERE trim(m) <> '' LIMIT 500);
    DELETE FROM public.coupon_people WHERE coupon_id = v_id;
    INSERT INTO public.coupon_people SELECT v_id, u.id FROM auth.users u WHERE lower(u.email) = ANY (v_mails);
    v_unknown := ARRAY(SELECT m FROM unnest(v_mails) m WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = m));
  END IF;
  PERFORM private.log_audit(v_me, CASE WHEN v_old IS NULL THEN 'CREATE_COUPON' ELSE 'UPDATE_COUPON' END, 'coupons', v_id, jsonb_build_object('before', v_old, 'after', to_jsonb(c) - 'id' - 'created_by' - 'created_at' - 'updated_at'));
  RETURN jsonb_build_object('id', v_id, 'unknown', to_jsonb(v_unknown));
END $$;
-- Pausing works at once and needs no second confirmation. Turning on does.
CREATE FUNCTION public.set_coupon_active(p_id UUID, p_on BOOLEAN) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); c public.coupons%ROWTYPE;
BEGIN
  IF p_on THEN PERFORM private.need_identity(); END IF;
  UPDATE public.coupons SET is_active = coalesce(p_on, false), updated_at = now() WHERE id = p_id AND (NOT coalesce(p_on, false) OR ends_at > now()) RETURNING * INTO c;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_COUPON: The end date is over. Change it first' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.log_audit(v_me, CASE WHEN p_on THEN 'START_COUPON' ELSE 'PAUSE_COUPON' END, 'coupons', p_id, jsonb_build_object('code', c.code));
  RETURN jsonb_build_object('id', p_id, 'is_active', c.is_active);
END $$;
CREATE FUNCTION public.get_coupons() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.need_admin();
  RETURN jsonb_build_object('can_change', private.is_ride_super_admin(), 'coupons', (SELECT coalesce(jsonb_agg(to_jsonb(c) - 'created_by' || jsonb_build_object('used', u.used, 'held', u.held, 'given_paise', u.given, 'reserved_paise', u.reserved, 'back', u.back,
        'people', CASE WHEN c.audience = 'selected' AND private.is_ride_super_admin() THEN (SELECT coalesce(jsonb_agg(a.email ORDER BY a.email), '[]'::jsonb) FROM public.coupon_people p JOIN auth.users a ON a.id = p.user_id WHERE p.coupon_id = c.id) END) ORDER BY c.is_active DESC, c.created_at DESC), '[]'::jsonb)
    FROM public.coupons c CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE state = 'used') used, count(*) FILTER (WHERE state IN ('held', 'locked')) held, coalesce(sum(discount_paise) FILTER (WHERE state = 'used'), 0) given,
        coalesce(sum(discount_paise) FILTER (WHERE state IN ('held', 'locked')), 0) reserved, count(*) FILTER (WHERE state IN ('released', 'refunded')) back FROM public.coupon_uses WHERE coupon_id = c.id) u));
END $$;
-- Only paid bookings count, and no sandbox payment.
CREATE FUNCTION public.get_promotion_report(p_from DATE DEFAULT NULL, p_to DATE DEFAULT NULL) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.need_admin();
  RETURN (WITH u AS (
      SELECT c.state, c.service, c.discount_paise, c.over_fee_paise,
        coalesce((SELECT (q.service_charge * 100)::bigint FROM public.payments p JOIN public.quotations q ON q.id = p.quotation_id WHERE p.booking_id = c.booking_id AND p.status = 'verified' LIMIT 1),
          (SELECT (b.platform_fee_paise + b.discount_paise + b.transaction_fee_paise)::bigint FROM public.ride_bookings b WHERE b.id = c.booking_id), 0) AS fee_paise
      FROM public.coupon_uses c
      WHERE (p_from IS NULL OR c.created_at >= p_from::timestamp AT TIME ZONE 'Asia/Kolkata') AND (p_to IS NULL OR c.created_at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND NOT EXISTS (SELECT 1 FROM public.ride_payments r WHERE r.booking_id = c.booking_id AND r.mode = 'test'))
    SELECT jsonb_build_object('coupons', (SELECT count(*) FROM public.coupons), 'active', (SELECT count(*) FROM public.coupons WHERE is_active AND now() BETWEEN starts_at AND ends_at),
      'paid_bookings', count(*) FILTER (WHERE state = 'used'), 'waiting', count(*) FILTER (WHERE state IN ('held', 'locked')), 'given_back', count(*) FILTER (WHERE state IN ('released', 'refunded')),
      'discount_paise', coalesce(sum(discount_paise) FILTER (WHERE state = 'used'), 0), 'from_budget_paise', coalesce(sum(over_fee_paise) FILTER (WHERE state = 'used'), 0),
      'fees_after_paise', coalesce(sum(fee_paise - discount_paise) FILTER (WHERE state = 'used'), 0),
      'budget_paise', (SELECT coalesce(sum(budget_paise), 0) FROM public.coupons WHERE budget_paise IS NOT NULL AND is_active),
      'budget_left_paise', (SELECT coalesce(sum(k.budget_paise - (SELECT coalesce(sum(x.discount_paise), 0) FROM public.coupon_uses x WHERE x.coupon_id = k.id AND x.state IN ('held', 'locked', 'used'))), 0) FROM public.coupons k WHERE k.budget_paise IS NOT NULL AND k.is_active),
      'services', (SELECT coalesce(jsonb_object_agg(s.service, s.n), '{}'::jsonb) FROM (SELECT service, jsonb_build_object('paid', count(*), 'discount_paise', sum(discount_paise)) n FROM u WHERE state = 'used' GROUP BY service) s))
    FROM u);
END $$;

CREATE FUNCTION public.get_campaigns() RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.need_admin();
  RETURN jsonb_build_object('can_change', private.is_ride_super_admin(), 'site', (SELECT data FROM public.site_settings),
    'campaigns', (SELECT coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('code', (SELECT code FROM public.coupons k WHERE k.id = c.coupon_id)) ORDER BY c.is_active DESC, c.priority DESC, c.starts_at DESC), '[]'::jsonb) FROM public.campaigns c),
    'coupons', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name) ORDER BY code), '[]'::jsonb) FROM public.coupons WHERE is_public AND ends_at > now()));
END $$;
CREATE FUNCTION public.save_campaign(p JSONB) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v_id UUID := nullif(p->>'id', '')::uuid;
BEGIN
  IF (coalesce(p->>'title', '') || coalesce(p->>'subtitle', '') || coalesce(p->>'button', '')) ~ '[<>]' THEN RAISE EXCEPTION 'INVALID_CAMPAIGN: Use plain text without < or >' USING ERRCODE = 'P0001'; END IF;
  BEGIN
    IF v_id IS NULL THEN
      INSERT INTO public.campaigns (theme, title, starts_at, ends_at) VALUES (coalesce(p->>'theme', 'custom'), trim(p->>'title'), (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz) RETURNING id INTO v_id;
    END IF;
    UPDATE public.campaigns SET theme = coalesce(p->>'theme', 'custom'), title = trim(p->>'title'), subtitle = nullif(trim(p->>'subtitle'), ''), image_wide = nullif(p->>'image_wide', ''), image_phone = nullif(p->>'image_phone', ''),
      coupon_id = nullif(p->>'coupon_id', '')::uuid, starts_at = (p->>'starts_at')::timestamptz, ends_at = (p->>'ends_at')::timestamptz, button = trim(p->>'button'), link = trim(p->>'link'), priority = coalesce((p->>'priority')::integer, 0),
      services = ARRAY(SELECT jsonb_array_elements_text(coalesce(p->'services', '[]'::jsonb))), is_active = coalesce((p->>'is_active')::boolean, false), updated_at = now() WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Campaign not found' USING ERRCODE = 'P0001'; END IF;
  EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
    RAISE EXCEPTION 'INVALID_CAMPAIGN: Check the title, the dates, the services and the page of the button (it starts with /)' USING ERRCODE = 'P0001';
  END;
  PERFORM private.log_audit(v_me, 'SAVE_CAMPAIGN', 'campaigns', v_id, p - 'id');
  RETURN jsonb_build_object('id', v_id);
END $$;
CREATE FUNCTION public.delete_campaign(p_id UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); c public.campaigns%ROWTYPE;
BEGIN
  DELETE FROM public.campaigns WHERE id = p_id AND NOT is_active RETURNING * INTO c;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_CAMPAIGN: Turn the campaign off first' USING ERRCODE = 'P0001'; END IF;
  PERFORM private.log_audit(v_me, 'DELETE_CAMPAIGN', 'campaigns', p_id, to_jsonb(c));
  RETURN jsonb_build_object('id', p_id);
END $$;

-- Texts of the website. Only these keys, only plain text, and links only to https addresses.
CREATE FUNCTION public.save_site_settings(p JSONB) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me UUID := private.require_ride_super_admin(); v JSONB := '{}'::jsonb; k TEXT; t TEXT;
BEGIN
  FOREACH k IN ARRAY ARRAY['announcement', 'maintenance', 'hours', 'bus_text'] LOOP
    t := nullif(trim(p->>k), '');
    IF length(t) > 200 OR t ~ '[<>]' THEN RAISE EXCEPTION 'INVALID_SETTING: Use plain text of at most 200 letters' USING ERRCODE = 'P0001'; END IF;
    IF t IS NOT NULL THEN v := v || jsonb_build_object(k, t); END IF;
  END LOOP;
  t := nullif(regexp_replace(coalesce(p->>'whatsapp', ''), '[^0-9]', '', 'g'), '');
  IF t IS NOT NULL AND length(t) = 10 THEN t := '91' || t; END IF;
  IF t IS NOT NULL AND length(t) NOT BETWEEN 11 AND 15 THEN RAISE EXCEPTION 'INVALID_SETTING: Enter the WhatsApp number with 10 digits' USING ERRCODE = 'P0001'; END IF;
  IF t IS NOT NULL THEN v := v || jsonb_build_object('whatsapp', t); END IF;
  FOREACH k IN ARRAY ARRAY['instagram', 'facebook', 'x', 'youtube', 'linkedin', 'app_url'] LOOP
    t := nullif(trim(p->>k), '');
    CONTINUE WHEN t IS NULL;
    IF length(t) > 200 OR t !~ ('^https://([a-z0-9-]+\.)*' || CASE k WHEN 'instagram' THEN 'instagram\.com' WHEN 'facebook' THEN 'facebook\.com' WHEN 'x' THEN '(x|twitter)\.com' WHEN 'youtube' THEN '(youtube\.com|youtu\.be)' WHEN 'linkedin' THEN 'linkedin\.com' ELSE 'play\.google\.com' END || '/[A-Za-z0-9@._/?=&%-]+$') THEN
      RAISE EXCEPTION 'INVALID_SETTING: Check the address for %. It starts with https://', CASE k WHEN 'app_url' THEN 'the app (Google Play)' ELSE k END USING ERRCODE = 'P0001';
    END IF;
    v := v || jsonb_build_object(k, t);
  END LOOP;
  IF jsonb_typeof(p->'featured') = 'array' THEN v := v || jsonb_build_object('featured', (SELECT coalesce(jsonb_agg(s), '[]'::jsonb) FROM jsonb_array_elements_text(p->'featured') s WHERE s IN ('train', 'flight', 'ridemate', 'bus'))); END IF;
  UPDATE public.site_settings SET data = v, updated_at = now() WHERE id;
  PERFORM private.log_audit(v_me, 'SAVE_SITE_SETTINGS', 'site_settings', NULL, v);
  RETURN v;
END $$;

-- 8. Receipts and the ride payment card show the discount -------------------------------
CREATE OR REPLACE FUNCTION public.record_captured_razorpay_payment(
  p_order_id text, p_payment_id text, p_amount_paise bigint, p_currency text,
  p_method text, p_paid_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb; pid uuid; p public.payments%ROWTYPE; b public.bookings%ROWTYPE;
  q public.quotations%ROWTYPE; a public.agency_settings%ROWTYPE;
  customer_email text; customer_name text; n text; seq bigint; stamp timestamptz := now();
BEGIN
  result := public.capture_razorpay_payment(p_order_id, p_payment_id, p_amount_paise, p_currency);
  pid := (result->>'payment_id')::uuid;
  SELECT * INTO p FROM public.payments WHERE id = pid FOR UPDATE;
  IF NOT FOUND OR p.gateway_provider <> 'razorpay' OR p.status <> 'verified' THEN
    RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED';
  END IF;
  PERFORM public.sync_razorpay_attempt(p_order_id,p_payment_id,p_amount_paise,p_currency,'captured',p_method,coalesce(p_paid_at,stamp));
  IF EXISTS (SELECT 1 FROM public.payment_receipts WHERE payment_id = pid AND receipt_number IS NOT NULL) THEN
    RETURN result;
  END IF;
  UPDATE public.payments SET
    gateway_method = CASE WHEN p_method IN ('upi','card','netbanking','wallet','emi','paylater') THEN p_method ELSE NULL END,
    gateway_paid_at = coalesce(p_paid_at, p.verified_at, stamp) WHERE id = pid RETURNING * INTO p;
  SELECT * INTO b FROM public.bookings WHERE id = p.booking_id;
  SELECT * INTO q FROM public.quotations WHERE id = p.quotation_id;
  SELECT * INTO a FROM public.agency_settings ORDER BY updated_at DESC LIMIT 1;
  SELECT u.email, pr.full_name INTO customer_email, customer_name
    FROM auth.users u JOIN public.profiles pr ON pr.id = u.id WHERE u.id = p.customer_id;
  seq := nextval('public.payment_receipt_number_seq');
  n := 'YST-RCP-' || to_char(stamp AT TIME ZONE 'Asia/Kolkata','YYYY') || '-' ||
    lpad(seq::text, greatest(6,length(seq::text)), '0');
  INSERT INTO public.payment_receipts(payment_id, receipt_number, snapshot, generation_state, next_retry_at)
  VALUES (pid, n, jsonb_build_object(
    'receiptNumber', n, 'generatedAt', stamp, 'customerName', customer_name, 'customerEmail', customer_email,
    'bookingReference', b.booking_reference, 'travelType', b.travel_type, 'source', b.source,
    'destination', b.destination, 'journeyDate', b.journey_date, 'passengerCount', b.passenger_count,
    'bookingAmount', q.amount, 'serviceCharge', q.service_charge, 'discount', q.discount, 'amount', p.amount, 'currency', p.currency,
    'method', p.gateway_method, 'paymentId', p_payment_id, 'orderId', p_order_id,
    'paidAt', p.gateway_paid_at, 'verificationReference', n,
    'agencyName', a.agency_name, 'agencyAddress', a.address, 'agencyPhone', a.phone,
    'agencyEmail', a.email, 'logoPath', a.logo_path
  ), 'pending', now());
  RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.get_ride_booking_payment(p_booking_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
  SELECT jsonb_build_object('share_paise', b.contribution_paise, 'state', coalesce(p.state, 'unpaid'), 'enabled', private.ride_payments_open(b.passenger_id, r.payment_mode), 'test', b.contribution_paise > 0 AND r.payment_mode = 'test', 'timing', b.payment_timing,
      'paid_at', p.paid_at, 'refunded_paise', coalesce(p.refunded_paise, 0), 'disputed', private.ride_disputed(b.id), 'final', b.fare ? 'final_paise', 'agreed_paise', b.fare->'agreed_paise', 'seat_paise', b.fare->'seat_paise',
      'share_now_paise', CASE WHEN b.payment_timing = 'after' AND b.contribution_paise > 0 AND b.status IN ('REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS') THEN least(b.contribution_paise, private.ride_share_now(b)) END,
      'fare', CASE WHEN b.contribution_paise > 0 THEN r.fare END, 'part', b.to_fraction - b.from_fraction, 'seats', b.seats)
    || CASE WHEN b.passenger_id = auth.uid()
      THEN jsonb_build_object('amount_paise', b.contribution_paise + b.platform_fee_paise + b.transaction_fee_paise + b.tax_paise,
        'platform_fee_paise', b.platform_fee_paise + b.discount_paise, 'discount_paise', b.discount_paise, 'transaction_fee_paise', b.transaction_fee_paise, 'tax_paise', b.tax_paise, 'payout_utr', NULL)
      ELSE jsonb_build_object('amount_paise', b.contribution_paise, 'payout_utr', p.payout_utr, 'payout_at', p.payout_at) END
  FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id LEFT JOIN public.ride_payments p ON p.booking_id = b.id
  WHERE b.id = p_booking_id AND private.is_ride_booking_party(p_booking_id);
$function$;

DO $$ DECLARE f TEXT; BEGIN
  FOREACH f IN ARRAY ARRAY['private.coupon_worth(public.coupons, text, bigint, bigint)', 'private.has_paid_trip(uuid)', 'private.coupon_problem(public.coupons, uuid, uuid, text, text, text, bigint, integer)', 'private.coupon_booking(uuid)', 'private.write_discount(uuid)',
    'private.take_automatic_offer(uuid, uuid, text, text, text, bigint, bigint)', 'private.coupon_card(public.coupons)', 'private.need_admin()', 'private.offer_on_quotation()', 'private.offer_on_ride()', 'private.lock_discount()', 'private.finish_discount()', 'private.release_discount()'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION ' || f || ' FROM PUBLIC, anon, authenticated'; END LOOP;
  FOREACH f IN ARRAY ARRAY['apply_coupon(uuid, text)', 'remove_coupon(uuid)', 'get_booking_offers(uuid)', 'save_coupon(jsonb)', 'set_coupon_active(uuid, boolean)', 'get_coupons()', 'get_promotion_report(date, date)', 'get_campaigns()', 'save_campaign(jsonb)', 'delete_campaign(uuid)', 'save_site_settings(jsonb)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || f || ' FROM PUBLIC, anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || f || ' TO authenticated'; END LOOP;
  REVOKE ALL ON FUNCTION public.get_offers() FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.get_offers() TO anon, authenticated;
END $$;

-- Pictures of campaigns. Everybody may see them; only the upload function writes them.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('campaign-images', 'campaign-images', true, 1048576, ARRAY['image/jpeg', 'image/png', 'image/webp']) ON CONFLICT (id) DO NOTHING;
