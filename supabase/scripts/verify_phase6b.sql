-- Read-only Phase 6B Verification Script for Supabase SQL Editor
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'passengers' AND column_name = 'berth_preference';

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'tickets' AND column_name = 'actual_ticket_cost';

SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'admin_payment_profiles';
