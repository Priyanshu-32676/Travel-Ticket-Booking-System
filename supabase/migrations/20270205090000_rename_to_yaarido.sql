-- The service is now called Yaarido. Only texts change: no booking, payment, receipt or account is touched.
-- Notices that were already sent and receipts that already exist keep the name they were made with.

-- Notices and the refund document that the database writes itself. The rest of each function stays exactly as it is.
DO $$
DECLARE v_fn REGPROCEDURE; v_old TEXT; v_count INT := 0;
BEGIN
  FOR v_fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'private') AND p.prokind = 'f' AND p.prosrc LIKE '%YatraSetu%'
  LOOP
    v_old := pg_get_functiondef(v_fn);
    EXECUTE replace(replace(v_old, 'YatraSetu Travels', 'Yaarido'), 'YatraSetu', 'Yaarido');
    v_count := v_count + 1;
  END LOOP;
  IF v_count = 0 THEN RAISE EXCEPTION 'RENAME_FOUND_NOTHING'; END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'private') AND p.prokind = 'f' AND p.prosrc LIKE '%YatraSetu%') THEN RAISE EXCEPTION 'RENAME_INCOMPLETE'; END IF;
END $$;

-- The name on the contact page, in e-mails and on new receipts. A name that the owner typed in Settings stays.
UPDATE public.agency_settings SET agency_name = 'Yaarido' WHERE agency_name IN ('YatraSetu Travels', 'YatraSetu');

-- The RideMate policies carry the new name. A changed text is a new version: members see and accept it at their next step.
-- Earlier acceptances stay on record.
UPDATE public.ride_feature_flags SET policy_version = '2027-01-01-draft-6' WHERE id = 1;
