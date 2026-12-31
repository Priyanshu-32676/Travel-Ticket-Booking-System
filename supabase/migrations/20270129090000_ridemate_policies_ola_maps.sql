-- The privacy, disclosure and service texts now name Ola Maps in place of Geoapify. A changed text is a new version:
-- members see and accept it at their next step. Earlier acceptances stay on record.
UPDATE public.ride_feature_flags SET policy_version = '2027-01-01-draft-5' WHERE id = 1;
