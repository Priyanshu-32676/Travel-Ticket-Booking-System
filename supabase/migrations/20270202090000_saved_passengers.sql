-- Passengers that a customer chose to keep for the next booking. Only the customer sees them, and deleting the account deletes them.
CREATE TABLE public.saved_passengers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100 AND full_name !~ '[<>]'),
  age INTEGER NOT NULL CHECK (age BETWEEN 1 AND 120), -- the age on the day it was saved
  gender TEXT NOT NULL CHECK (gender IN ('male', 'female', 'other')),
  passenger_type TEXT NOT NULL DEFAULT 'adult' CHECK (passenger_type IN ('adult', 'child', 'infant')),
  berth_preference TEXT CHECK (length(berth_preference) <= 30),
  consent_at TIMESTAMPTZ NOT NULL DEFAULT now(), -- when the customer ticked the box
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX saved_passengers_one ON public.saved_passengers (user_id, lower(trim(full_name)));
ALTER TABLE public.saved_passengers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_passengers FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.saved_passengers TO authenticated;
GRANT INSERT (full_name, age, gender, passenger_type, berth_preference) ON public.saved_passengers TO authenticated;
CREATE POLICY saved_passengers_read ON public.saved_passengers FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY saved_passengers_add ON public.saved_passengers FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY saved_passengers_remove ON public.saved_passengers FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION private.limit_saved_passengers() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('saved_passengers' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM public.saved_passengers WHERE user_id = NEW.user_id) >= 12 THEN
    RAISE EXCEPTION 'LIMIT_REACHED: You can keep 12 passengers. Remove one first' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.limit_saved_passengers() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER limit_saved_passengers BEFORE INSERT ON public.saved_passengers FOR EACH ROW EXECUTE FUNCTION private.limit_saved_passengers();
