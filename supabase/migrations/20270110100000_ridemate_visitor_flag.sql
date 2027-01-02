-- The public RideMate page reads every switch it shows in one question. Visitors had no right to the community switch,
-- so the whole question was refused. It is a plain yes or no. The rates, notes and payment switch stay closed to visitors.
GRANT SELECT (college_rides_enabled) ON public.ride_feature_flags TO anon;
