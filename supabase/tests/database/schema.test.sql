BEGIN;
SELECT plan(19);

-- 1. All 13 application tables exist
SELECT has_table('public', 'profiles', 'profiles table exists');
SELECT has_table('public', 'user_roles', 'user_roles table exists');
SELECT has_table('public', 'agency_settings', 'agency_settings table exists');
SELECT has_table('public', 'bookings', 'bookings table exists');
SELECT has_table('public', 'passengers', 'passengers table exists');
SELECT has_table('public', 'quotations', 'quotations table exists');
SELECT has_table('public', 'payments', 'payments table exists');
SELECT has_table('public', 'payment_receipts', 'payment_receipts table exists');
SELECT has_table('public', 'tickets', 'tickets table exists');
SELECT has_table('public', 'booking_status_history', 'booking_status_history table exists');
SELECT has_table('public', 'notifications', 'notifications table exists');
SELECT has_table('public', 'audit_logs', 'audit_logs table exists');
SELECT has_table('public', 'admin_invitations', 'admin_invitations table exists');

-- 2. Exact column sets (no missing, no extra)
SELECT columns_are('public', 'profiles', ARRAY['id','full_name','phone','created_at','updated_at']);
SELECT columns_are('public', 'user_roles', ARRAY['id','user_id','role','created_at']);
SELECT columns_are('public', 'bookings', ARRAY['id','booking_reference','customer_id','travel_type','source','destination','journey_date','return_date','passenger_count','special_requirements','status','assigned_admin_id','created_at','updated_at']);

-- 3. Primary keys & Foreign keys
SELECT has_pk('public', 'bookings', 'bookings has PK');
SELECT has_fk('public', 'payments', 'payments has FK');

-- 4. RLS enabled on all 13 tables
SELECT is(
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true),
  13,
  'All 13 public tables have RLS enabled'
);

SELECT * FROM finish();
ROLLBACK;
