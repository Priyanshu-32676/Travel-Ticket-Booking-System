-- Read-only Verification Script for Issue #18 (Booking Feedback)
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'booking_feedback';
SELECT policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' AND tablename = 'booking_feedback';
SELECT proname, prosecdef, proconfig FROM pg_proc WHERE proname = 'submit_booking_feedback';
