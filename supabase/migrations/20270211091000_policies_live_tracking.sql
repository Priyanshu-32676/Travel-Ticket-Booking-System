-- The policies say what live tracking keeps: the position and the road driven, until sharing stops or the ride ends.
-- Members accept the new version with their next step.
UPDATE public.ride_feature_flags SET policy_version = '2027-01-01-draft-8' WHERE id = 1;
