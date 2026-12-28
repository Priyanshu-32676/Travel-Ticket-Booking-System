-- 20261229090100_feedback_require_rating.sql
-- Ensure non-skipped feedback cannot have NULL rating (PostgreSQL CHECK UNKNOWN guard)

ALTER TABLE public.booking_feedback
  ADD CONSTRAINT booking_feedback_require_rating
  CHECK (skipped OR rating IS NOT NULL);
