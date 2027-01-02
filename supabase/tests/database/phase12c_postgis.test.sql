-- Executable PostgreSQL + PostGIS integration test for Phase 12C.2
BEGIN;
SELECT plan(4);
SELECT has_extension('postgis', 'PostGIS extension must be installed');
SELECT has_table('public', 'rides', 'rides table exists');
SELECT has_function('public', 'get_matching_rides', 'get_matching_rides RPC exists');
SELECT has_function('public', 'create_passenger_ride_request', 'create_passenger_ride_request RPC exists');
SELECT * FROM finish();
ROLLBACK;
