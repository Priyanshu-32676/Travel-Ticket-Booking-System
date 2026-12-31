-- Phase 8, part 1. Nothing is deleted or rewritten; existing rows are not checked again.
-- 1. my_staff_session(): Edge Functions ask with the caller's own session, before they read or store a file.
-- 2. Limits for travel requests, so that one account cannot flood the agency or store endless text.
-- 3. The website roles lose table rights that they never need (row level security does not cover TRUNCATE).

CREATE OR REPLACE FUNCTION public.my_staff_session() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT CASE WHEN private.is_admin() THEN 'ok' ELSE 'not_staff' END;
$$;
REVOKE ALL ON FUNCTION public.my_staff_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_staff_session() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.limit_booking_requests() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NEW.passenger_count > 60 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: At most 60 passengers in one request' USING ERRCODE = 'P0001';
  END IF;
  IF greatest(length(NEW.source), length(NEW.destination), length(NEW.train_number_or_name), length(NEW.boarding_station)) > 200
     OR length(NEW.special_requirements) > 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Text is too long' USING ERRCODE = 'P0001';
  END IF;
  -- Two requests at the same moment must not both pass.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('booking-request:' || NEW.customer_id::text, 0));
  IF (SELECT count(*) FROM public.bookings b WHERE b.customer_id = NEW.customer_id AND b.created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'TOO_MANY_REQUESTS: 20 requests in 24 hours' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS limit_booking_requests ON public.bookings;
CREATE TRIGGER limit_booking_requests BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION private.limit_booking_requests();

CREATE OR REPLACE FUNCTION private.limit_text() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  -- Names and phone numbers of customers and passengers. A stored value that is not changed is left alone.
  IF length(NEW.full_name) > 120 AND (TG_OP = 'INSERT' OR NEW.full_name IS DISTINCT FROM OLD.full_name) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Name is too long' USING ERRCODE = 'P0001';
  END IF;
  IF TG_TABLE_NAME = 'profiles' THEN
    IF length(NEW.phone) > 30 AND (TG_OP = 'INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Phone number is too long' USING ERRCODE = 'P0001';
    END IF;
  ELSIF length(NEW.berth_preference) > 40 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Text is too long' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS limit_text ON public.profiles;
CREATE TRIGGER limit_text BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.limit_text();
DROP TRIGGER IF EXISTS limit_text ON public.passengers;
CREATE TRIGGER limit_text BEFORE INSERT OR UPDATE ON public.passengers FOR EACH ROW EXECUTE FUNCTION private.limit_text();
REVOKE ALL ON FUNCTION private.limit_booking_requests(), private.limit_text() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.oid::regclass AS name FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND pg_get_userbyid(c.relowner) = current_user LOOP
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON %s FROM anon, authenticated', t.name);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
