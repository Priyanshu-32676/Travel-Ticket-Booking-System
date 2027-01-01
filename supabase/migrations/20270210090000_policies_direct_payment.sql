-- The policies describe the third way to pay (fee first, driver directly). Members accept the new version with their next step.
UPDATE public.ride_feature_flags SET policy_version = '2027-01-01-draft-7' WHERE id = 1;
