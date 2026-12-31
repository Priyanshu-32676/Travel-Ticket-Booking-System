-- Manual review cases are separate from immutable payment records and legacy refunds.
CREATE TABLE public.refund_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  payment_id uuid REFERENCES public.payments(id),
  reason text NOT NULL CHECK (reason IN ('booking_failed','cancellation','debit_reported','other')),
  detail text NOT NULL CHECK (length(trim(detail)) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','APPROVED','REJECTED','PROCESSING','REFUNDED','REFUND_FAILED')),
  eligibility text NOT NULL DEFAULT 'UNCONFIRMED' CHECK (eligibility IN ('UNCONFIRMED','ELIGIBLE','INELIGIBLE')),
  original_paise bigint NOT NULL CHECK (original_paise >= 0),
  requested_paise bigint NOT NULL CHECK (requested_paise >= 0),
  approved_paise bigint CHECK (approved_paise > 0 AND approved_paise <= original_paise),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  method text NOT NULL DEFAULT 'original' CHECK (method IN ('original','external')),
  destination_mask text, destination_ciphertext text,
  destination_verified boolean NOT NULL DEFAULT false, external_allowed boolean NOT NULL DEFAULT false,
  gateway_refund_id text UNIQUE CHECK (gateway_refund_id IS NULL OR gateway_refund_id ~ '^rfnd_[A-Za-z0-9]+$'),
  external_utr text UNIQUE, proof_path text UNIQUE, remarks text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES public.profiles(id), processed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz, processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('APPROVED','PROCESSING','REFUNDED') OR (eligibility = 'ELIGIBLE' AND approved_paise IS NOT NULL AND payment_id IS NOT NULL))
);
CREATE UNIQUE INDEX refund_cases_one_open_booking ON public.refund_cases(booking_id)
  WHERE status NOT IN ('REJECTED','REFUNDED','REFUND_FAILED');
CREATE UNIQUE INDEX refund_cases_one_open_payment ON public.refund_cases(payment_id)
  WHERE payment_id IS NOT NULL AND status NOT IN ('REJECTED','REFUNDED','REFUND_FAILED');
CREATE INDEX refund_cases_customer ON public.refund_cases(customer_id, created_at DESC);
CREATE TABLE public.refund_case_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES public.refund_cases(id), actor_id uuid REFERENCES public.profiles(id),
  action text NOT NULL, status text NOT NULL, reference text, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.refund_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_case_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.refund_cases, public.refund_case_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.refund_cases, public.refund_case_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.refund_case_events_id_seq TO service_role;

-- Serialize legacy and new requests on the payment row, including legacy RPC callers.
CREATE FUNCTION private.guard_refund_case_legacy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.payments WHERE id = NEW.payment_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.refund_cases WHERE payment_id = NEW.payment_id AND status NOT IN ('REJECTED','REFUND_FAILED')) THEN
    RAISE EXCEPTION 'REFUND_CASE_EXISTS';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_refund_case_legacy BEFORE INSERT ON public.refunds FOR EACH ROW EXECUTE FUNCTION private.guard_refund_case_legacy();
-- The old completion RPC cannot certify a gateway refund or bypass the new workflow.
CREATE FUNCTION private.guard_legacy_gateway_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.completed_at IS NOT NULL AND OLD.completed_at IS NULL AND EXISTS (
    SELECT 1 FROM public.payments WHERE id = NEW.payment_id AND gateway_provider = 'razorpay'
      AND gateway_refunded_paise < (amount * 100)::bigint
  ) THEN RAISE EXCEPTION 'PROVIDER_CONFIRMATION_REQUIRED'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_legacy_gateway_completion BEFORE UPDATE ON public.refunds FOR EACH ROW EXECUTE FUNCTION private.guard_legacy_gateway_completion();
-- New requests must use the reviewed workflow. Existing legacy rows remain readable and completable.
REVOKE EXECUTE ON FUNCTION public.initiate_refund(uuid,text) FROM PUBLIC, anon, authenticated;
-- Keep historical destinations private while preserving the legacy refund record workflow.
CREATE FUNCTION private.mask_legacy_refund(r jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (r - 'refund_upi_id') || jsonb_build_object('refund_upi_id', CASE WHEN r->>'refund_upi_id' IS NULL THEN NULL
    ELSE left(r->>'refund_upi_id',1) || '***@' || split_part(r->>'refund_upi_id','@',2) END)
$$;
REVOKE ALL ON FUNCTION private.mask_legacy_refund(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON public.refunds FROM authenticated;
GRANT SELECT (id,booking_id,payment_id,customer_id,initiated_by,reason,amount_due,currency,refund_amount,
  refund_utr,refund_date,proof_path,locked_at,completed_by,completed_at,created_at,target_at) ON public.refunds TO authenticated;
CREATE FUNCTION public.legacy_refund_summary(p_booking uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.refunds%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.refunds WHERE booking_id=p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT ((private.is_customer() AND r.customer_id=auth.uid()) OR private.is_admin()) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  RETURN private.mask_legacy_refund(to_jsonb(r));
END; $$;
CREATE FUNCTION public.lock_legacy_refund(p_booking uuid, p_mask text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.refunds%ROWTYPE; masked jsonb;
BEGIN
  SELECT * INTO r FROM public.refunds WHERE booking_id=p_booking FOR UPDATE;
  IF NOT FOUND OR NOT private.is_admin() THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  masked := private.mask_legacy_refund(to_jsonb(r));
  IF COALESCE(masked->>'refund_upi_id','') <> COALESCE(p_mask,'') THEN RAISE EXCEPTION 'DESTINATION_MISMATCH'; END IF;
  RETURN private.mask_legacy_refund(public.lock_refund_destination(p_booking,r.refund_upi_id));
END; $$;
CREATE FUNCTION public.complete_legacy_refund(p_booking uuid,p_amount numeric,p_utr text,p_date date,p_proof boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.refunds WHERE booking_id=p_booking AND refund_upi_id IS NOT NULL AND proof_path IS NULL) THEN
    RAISE EXCEPTION 'REFUND_PROOF_REQUIRED';
  END IF;
  RETURN private.mask_legacy_refund(public.complete_refund(p_booking,p_amount,p_utr,p_date,p_proof));
END;
$$;
CREATE FUNCTION public.clear_legacy_refund_destination(p_booking uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.mask_legacy_refund(public.submit_refund_upi(p_booking,NULL))
$$;
REVOKE EXECUTE ON FUNCTION public.lock_refund_destination(uuid,text), public.complete_refund(uuid,numeric,text,date,boolean),
  public.submit_refund_upi(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.legacy_refund_summary(uuid), public.lock_legacy_refund(uuid,text),
  public.complete_legacy_refund(uuid,numeric,text,date,boolean), public.clear_legacy_refund_destination(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legacy_refund_summary(uuid), public.lock_legacy_refund(uuid,text),
  public.complete_legacy_refund(uuid,numeric,text,date,boolean), public.clear_legacy_refund_destination(uuid) TO authenticated;
CREATE FUNCTION public.reveal_legacy_refund_destination(p_actor uuid,p_booking uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE destination text; rid uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles ur JOIN auth.users u ON u.id=ur.user_id
    JOIN public.bookings b ON b.assigned_admin_id=ur.user_id WHERE ur.user_id=p_actor AND ur.role='admin'
    AND u.email_confirmed_at IS NOT NULL AND b.id=p_booking) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
  SELECT id,refund_upi_id INTO rid,destination FROM public.refunds WHERE booking_id=p_booking AND completed_at IS NULL;
  IF destination IS NULL THEN RAISE EXCEPTION 'DESTINATION_UNAVAILABLE'; END IF;
  PERFORM private.log_audit(p_actor,'REVEAL_LEGACY_REFUND_DESTINATION','refunds',rid,'{}'::jsonb);
  RETURN destination;
END; $$;
REVOKE ALL ON FUNCTION public.reveal_legacy_refund_destination(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reveal_legacy_refund_destination(uuid,uuid) TO service_role;
CREATE FUNCTION private.guard_ticket_during_refund_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.bookings WHERE id=NEW.booking_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.refund_cases WHERE booking_id=NEW.booking_id AND reason='booking_failed'
    AND status IN ('APPROVED','PROCESSING','REFUNDED')) THEN RAISE EXCEPTION 'REFUND_REVIEW_ACTIVE'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_ticket_during_refund_review BEFORE INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION private.guard_ticket_during_refund_review();

-- Only the authenticated Edge Function may invoke this RPC. The actor is verified there
-- and checked again here. Gateway evidence is obtained server-side for each money action.
CREATE FUNCTION public.manage_refund_case(p_actor uuid, p_action text, p_data jsonb DEFAULT '{}', p_evidence jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  role_name text; c public.refund_cases%ROWTYPE; b public.bookings%ROWTYPE; p public.payments%ROWTYPE;
  cid uuid; bid uuid; amt bigint; st text; msg text; previous_status text; recipient record;
BEGIN
  SELECT ur.role::text INTO role_name FROM public.user_roles ur JOIN auth.users u ON u.id = ur.user_id
    WHERE ur.user_id = p_actor AND u.email_confirmed_at IS NOT NULL;
  IF role_name IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_action = 'count' THEN
    IF role_name <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
    RETURN jsonb_build_object('pending', (SELECT count(*) FROM public.refund_cases
      WHERE status IN ('REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION')));
  END IF;
  IF p_action = 'list' THEN
    RETURN COALESCE((SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
      SELECT r.created_at, (to_jsonb(r) - 'destination_ciphertext' - 'proof_path') || jsonb_build_object(
        'has_proof', r.proof_path IS NOT NULL, 'booking_reference', bb.booking_reference,
        'customer_name', pr.full_name, 'payment_reference', pp.utr_number,
        'order_reference', oo.gateway_order_id, 'payment_method', a.method,
        'history', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', e.action, 'status', e.status, 'reference', e.reference, 'created_at', e.created_at) ORDER BY e.id)
          FROM public.refund_case_events e WHERE e.case_id = r.id), '[]'::jsonb)) AS item
      FROM public.refund_cases r JOIN public.bookings bb ON bb.id = r.booking_id
      JOIN public.profiles pr ON pr.id = r.customer_id LEFT JOIN public.payments pp ON pp.id = r.payment_id
      LEFT JOIN public.razorpay_orders oo ON oo.booking_id = r.booking_id
      LEFT JOIN public.razorpay_payment_attempts a ON a.gateway_payment_id = pp.utr_number
      WHERE role_name = 'admin' OR (role_name = 'customer' AND r.customer_id = p_actor)
    ) x), '[]'::jsonb);
  END IF;
  IF p_action IN ('request','admin_request') THEN
    IF (p_action='request' AND role_name <> 'customer') OR (p_action='admin_request' AND role_name <> 'admin') THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
    bid := (p_data->>'booking_id')::uuid;
    SELECT * INTO b FROM public.bookings WHERE id = bid AND (customer_id = p_actor OR (role_name='admin' AND assigned_admin_id=p_actor)) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
    IF p_action='admin_request' AND (p_data->>'reason' IS DISTINCT FROM 'booking_failed' OR b.status NOT IN ('payment_verified','booking_in_progress') OR EXISTS (SELECT 1 FROM public.tickets WHERE booking_id=bid)) THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
    SELECT * INTO p FROM public.payments WHERE booking_id = bid AND status = 'verified' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND AND p_data->>'reason' <> 'debit_reported' THEN RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED'; END IF;
    IF p.id IS NOT NULL AND (p.gateway_refunded_paise >= (p.amount * 100)::bigint OR EXISTS (SELECT 1 FROM public.refunds WHERE payment_id = p.id)) THEN
      RAISE EXCEPTION 'REFUND_ALREADY_EXISTS';
    END IF;
    INSERT INTO public.refund_cases(booking_id,customer_id,payment_id,reason,detail,status,original_paise,requested_paise,currency)
      VALUES (bid,b.customer_id,p.id,p_data->>'reason',trim(p_data->>'detail'),
        CASE WHEN p.id IS NULL THEN 'AWAITING_RECONCILIATION' ELSE 'REQUESTED' END,
        COALESCE((p.amount * 100)::bigint,0),COALESCE((p.amount * 100)::bigint,0),COALESCE(p.currency,'INR')) RETURNING * INTO c;
  ELSE
    cid := (p_data->>'id')::uuid;
    SELECT * INTO c FROM public.refund_cases WHERE id = cid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
    previous_status := c.status;
    IF role_name <> 'admin' AND NOT (role_name = 'customer' AND c.customer_id = p_actor AND p_action IN ('ack','submit_destination')) THEN RAISE EXCEPTION 'FORBIDDEN_ROLE'; END IF;
    SELECT * INTO b FROM public.bookings WHERE id = c.booking_id FOR UPDATE;
    SELECT * INTO p FROM public.payments WHERE id = c.payment_id FOR UPDATE;
    IF p_action = 'ack' THEN
      IF c.status <> 'REFUNDED' THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
      RETURN to_jsonb(c) - 'destination_ciphertext' - 'proof_path';
    ELSIF p_action = 'review' THEN
      IF c.status NOT IN ('REQUESTED','AWAITING_RECONCILIATION','REFUND_FAILED') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
      c.status := 'UNDER_REVIEW';
    ELSIF p_action = 'investigate' THEN
      IF c.status NOT IN ('REQUESTED','UNDER_REVIEW','APPROVED') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
      c.status := 'AWAITING_RECONCILIATION';
    ELSIF p_action = 'reject' THEN
      IF c.status NOT IN ('REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','REFUND_FAILED') OR length(trim(COALESCE(p_data->>'remarks',''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'INVALID_STATUS_OR_REASON'; END IF;
      c.status := 'REJECTED'; c.eligibility := 'INELIGIBLE'; c.remarks := trim(p_data->>'remarks'); c.reviewed_by := p_actor; c.reviewed_at := now();
    ELSIF p_action = 'reconcile' THEN
      IF c.status NOT IN ('REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','REFUND_FAILED') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
      SELECT * INTO p FROM public.payments WHERE booking_id = c.booking_id AND status = 'verified' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
      IF p.id IS NULL OR (p.gateway_provider = 'razorpay' AND
        (p_evidence->>'payment_id' IS DISTINCT FROM p.utr_number OR p_evidence->>'captured' IS DISTINCT FROM 'true')) THEN
        c.status := 'AWAITING_RECONCILIATION'; c.remarks := 'Capture has not been confirmed. No refund is payable.';
      ELSE
        IF EXISTS (SELECT 1 FROM public.refunds WHERE payment_id=p.id) OR p.gateway_refund_state IN ('processing','partial','refunded') THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
        c.payment_id := p.id; c.original_paise := (p.amount * 100)::bigint; c.requested_paise := c.original_paise;
        c.currency := p.currency; c.status := 'UNDER_REVIEW'; c.remarks := 'Payment verified. Eligibility requires administrator review.';
      END IF;
    ELSIF p_action IN ('approve','process','external_complete','record_gateway') THEN
      IF p.id IS NULL OR p.status <> 'verified' OR p.booking_id <> c.booking_id THEN RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED'; END IF;
      IF p.gateway_provider = 'razorpay' AND (p_evidence->>'payment_id' IS DISTINCT FROM p.utr_number OR p_evidence->>'captured' IS DISTINCT FROM 'true') THEN RAISE EXCEPTION 'RECONCILIATION_REQUIRED'; END IF;
      IF p.gateway_provider = 'razorpay' AND p_action IN ('approve','process','external_complete') AND
        (p_evidence->>'pending_refund' IS DISTINCT FROM 'false' OR COALESCE((p_evidence->>'refunded_paise')::bigint,0) > 0) THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
      IF p.gateway_refund_state IN ('processing','partial','refunded') AND p_action IN ('approve','process','external_complete') THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
      IF EXISTS (SELECT 1 FROM public.refunds WHERE payment_id = p.id) THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
      IF p_action = 'approve' THEN
        IF c.status NOT IN ('REQUESTED','UNDER_REVIEW','AWAITING_RECONCILIATION','REFUND_FAILED') OR p_data->>'policy_confirmed' IS DISTINCT FROM 'true' OR length(trim(COALESCE(p_data->>'remarks',''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'REVIEW_REQUIRED'; END IF;
        IF c.gateway_refund_id IS NOT NULL THEN
          IF p_evidence->>'previous_refund_failed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
          c.gateway_refund_id := NULL;
        END IF;
        IF c.reason = 'booking_failed' AND EXISTS (SELECT 1 FROM public.tickets WHERE booking_id = b.id) THEN RAISE EXCEPTION 'TICKET_EXISTS'; END IF;
        IF c.reason = 'booking_failed' AND b.status NOT IN ('payment_verified','booking_in_progress') THEN RAISE EXCEPTION 'INVALID_BOOKING_STATUS'; END IF;
        IF c.reason = 'cancellation' AND (p_data->>'cancellation_confirmed' IS DISTINCT FROM 'true' OR
          b.status NOT IN ('payment_verified','booking_in_progress','confirmed','cancelled')) THEN RAISE EXCEPTION 'CANCELLATION_REVIEW_REQUIRED'; END IF;
        IF c.reason = 'debit_reported' AND p_evidence->>'captured' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'RECONCILIATION_REQUIRED'; END IF;
        amt := (p_data->>'amount_paise')::bigint;
        IF amt IS NULL OR amt < 1 OR amt > (p.amount * 100)::bigint - p.gateway_refunded_paise -
          COALESCE((SELECT sum(approved_paise) FROM public.refund_cases WHERE payment_id=p.id AND method='external' AND status='REFUNDED' AND id<>c.id),0) THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
        c.approved_paise := amt; c.eligibility := 'ELIGIBLE'; c.status := 'APPROVED';
        c.remarks := trim(p_data->>'remarks'); c.reviewed_by := p_actor; c.reviewed_at := now();
        IF c.reason = 'cancellation' AND b.status <> 'cancelled' THEN
          UPDATE public.bookings SET status='cancelled' WHERE id=b.id;
          PERFORM private.log_booking_status(b.id,b.status,'cancelled',p_actor,'Cancellation confirmed by refund reviewer');
        END IF;
      ELSIF p_action = 'process' THEN
        IF c.status <> 'APPROVED' THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
        c.method := COALESCE(p_data->>'method','original');
        IF c.method NOT IN ('original','external') OR (c.method = 'original' AND p.gateway_provider IS DISTINCT FROM 'razorpay') THEN RAISE EXCEPTION 'INVALID_METHOD'; END IF;
        IF c.method = 'external' AND (p_data->>'external_permitted' IS DISTINCT FROM 'true' OR c.destination_verified IS NOT TRUE OR c.destination_ciphertext IS NULL) THEN RAISE EXCEPTION 'DESTINATION_VERIFICATION_REQUIRED'; END IF;
        c.status := 'PROCESSING'; c.processed_by := p_actor;
      ELSIF p_action = 'record_gateway' THEN
        IF c.status <> 'PROCESSING' OR c.method <> 'original' OR p_evidence->>'refund_payment_id' IS DISTINCT FROM p.utr_number OR (p_evidence->>'refund_amount')::bigint IS DISTINCT FROM c.approved_paise OR COALESCE(p_evidence->>'refund_id','') !~ '^rfnd_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'REFUND_MISMATCH'; END IF;
        IF c.gateway_refund_id IS NOT NULL AND c.gateway_refund_id <> p_evidence->>'refund_id' THEN RAISE EXCEPTION 'REFUND_ALREADY_EXISTS'; END IF;
        c.gateway_refund_id := p_evidence->>'refund_id'; st := p_evidence->>'refund_status';
        IF st = 'processed' THEN c.status := 'REFUNDED'; c.processed_at := now();
        ELSIF st = 'failed' THEN c.status := 'REFUND_FAILED';
        ELSIF st IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'REFUND_MISMATCH'; END IF;
      ELSE
        IF c.status <> 'PROCESSING' OR c.method <> 'external' OR c.proof_path IS NULL OR p_data->>'bank_confirmed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'EXTERNAL_REVIEW_REQUIRED'; END IF;
        IF COALESCE(p_data->>'utr','') !~ '^[A-Za-z0-9_-]{6,64}$' THEN RAISE EXCEPTION 'INVALID_UTR'; END IF;
        c.external_utr := upper(p_data->>'utr'); c.status := 'REFUNDED'; c.processed_at := now(); c.processed_by := p_actor;
      END IF;
    ELSIF p_action = 'authorize_external' THEN
      IF c.status NOT IN ('UNDER_REVIEW','APPROVED') OR p_data->>'permitted' IS DISTINCT FROM 'true' OR
        length(trim(COALESCE(p_data->>'remarks',''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'EXTERNAL_REVIEW_REQUIRED'; END IF;
      c.external_allowed := true; c.remarks := trim(p_data->>'remarks');
    ELSIF p_action = 'submit_destination' THEN
      IF c.status NOT IN ('UNDER_REVIEW','APPROVED') OR NOT c.external_allowed OR
        COALESCE(p_data->>'ciphertext','') = '' OR COALESCE(p_data->>'mask','') = '' THEN RAISE EXCEPTION 'DESTINATION_VERIFICATION_REQUIRED'; END IF;
      c.destination_ciphertext := p_data->>'ciphertext'; c.destination_mask := p_data->>'mask'; c.destination_verified := false;
    ELSIF p_action = 'verify_destination' THEN
      IF c.status NOT IN ('UNDER_REVIEW','APPROVED') OR NOT c.external_allowed OR c.destination_ciphertext IS NULL OR
        p_data->>'verified' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'DESTINATION_VERIFICATION_REQUIRED'; END IF;
      c.destination_verified := true;
    ELSIF p_action = 'reveal_destination' THEN
      IF NOT c.external_allowed OR c.destination_ciphertext IS NULL THEN RAISE EXCEPTION 'DESTINATION_UNAVAILABLE'; END IF;
      INSERT INTO public.refund_case_events(case_id,actor_id,action,status) VALUES(c.id,p_actor,p_action,c.status);
      RETURN jsonb_build_object('ciphertext',c.destination_ciphertext);
    ELSIF p_action = 'proof' THEN
      IF c.status <> 'PROCESSING' OR c.method <> 'external' OR c.proof_path IS NOT NULL OR
        COALESCE(p_data->>'path','') !~ ('^' || c.id::text || '/[0-9a-f-]{36}\.(jpeg|png|webp)$') THEN RAISE EXCEPTION 'INVALID_PROOF'; END IF;
      c.proof_path := p_data->>'path';
    ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
    UPDATE public.refund_cases SET status=c.status, eligibility=c.eligibility, approved_paise=c.approved_paise,
      payment_id=c.payment_id, original_paise=c.original_paise, requested_paise=c.requested_paise, currency=c.currency,
      method=c.method, destination_ciphertext=c.destination_ciphertext, destination_mask=c.destination_mask,
      destination_verified=c.destination_verified, gateway_refund_id=c.gateway_refund_id, external_utr=c.external_utr,
      external_allowed=c.external_allowed,
      proof_path=c.proof_path, remarks=c.remarks, reviewed_by=c.reviewed_by, reviewed_at=c.reviewed_at,
      processed_by=c.processed_by, processed_at=c.processed_at, updated_at=now() WHERE id=c.id RETURNING * INTO c;
    IF c.status='REFUNDED' AND previous_status IS DISTINCT FROM c.status AND c.approved_paise=c.original_paise
      AND c.reason IN ('booking_failed','cancellation') AND b.status IN ('payment_verified','booking_in_progress','cancelled') THEN
      UPDATE public.bookings SET status='refunded' WHERE id=b.id;
      PERFORM private.log_booking_status(b.id,b.status,'refunded',p_actor,'Full refund recorded for reviewed case');
    END IF;
  END IF;
  INSERT INTO public.refund_case_events(case_id,actor_id,action,status,reference) VALUES(c.id,p_actor,p_action,c.status,c.gateway_refund_id);
  msg := CASE c.status WHEN 'REQUESTED' THEN 'Refund request received' WHEN 'UNDER_REVIEW' THEN 'Refund under review'
    WHEN 'AWAITING_RECONCILIATION' THEN 'Payment investigation required' WHEN 'APPROVED' THEN 'Refund approved'
    WHEN 'REJECTED' THEN 'Refund rejected' WHEN 'PROCESSING' THEN 'Refund processing'
    WHEN 'REFUNDED' THEN 'Refund recorded as processed' ELSE 'Refund processing failed' END;
  IF previous_status IS DISTINCT FROM c.status AND p_action IN ('request','admin_request','review','investigate','reconcile','approve','reject','process','record_gateway','external_complete') THEN
    PERFORM private.notify_user(c.customer_id,c.booking_id,msg,'Refund update for ' || b.booking_reference || ': ' || msg);
    PERFORM private.enqueue_email_event('REFUND_CASE_UPDATE',c.booking_id,c.customer_id,c.id::text,
      'refund-case:' || c.id::text || ':' || c.status || ':' || c.customer_id::text);
    FOR recipient IN SELECT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      IF recipient.user_id <> p_actor THEN
        PERFORM private.notify_user(recipient.user_id,c.booking_id,msg,'Refund case ' || c.id::text || ' for ' || b.booking_reference ||
          ' | Payment: ' || COALESCE((SELECT utr_number FROM public.payments WHERE id=c.payment_id),'unverified') ||
          ' | Requested: ' || c.currency || ' ' || (c.requested_paise::numeric / 100)::text || ' | Reason: ' || c.reason);
        IF p_action IN ('request','admin_request','investigate') THEN
          PERFORM private.enqueue_email_event('REFUND_CASE_UPDATE',c.booking_id,recipient.user_id,c.id::text,
            'refund-case:' || c.id::text || ':' || c.status || ':' || recipient.user_id::text);
        END IF;
      END IF;
    END LOOP;
  END IF;
  RETURN to_jsonb(c) - 'destination_ciphertext' - 'proof_path';
END; $$;
REVOKE ALL ON FUNCTION public.manage_refund_case(uuid,text,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_refund_case(uuid,text,jsonb,jsonb) TO service_role;
