// The nightly clean-up: what goes, what stays, and that a dry run changes nothing. Then a security check over every RideMate table and function.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
// A small stand-in for pg_cron, so that the new schedule is tested too (older migrations ask for the extension itself).
await db.exec(`CREATE SCHEMA cron;
  CREATE TABLE cron.job (jobid BIGINT GENERATED ALWAYS AS IDENTITY, jobname TEXT, schedule TEXT, command TEXT, active BOOLEAN DEFAULT true);
  CREATE TABLE cron.job_run_details (jobid BIGINT, runid BIGINT GENERATED ALWAYS AS IDENTITY, status TEXT, start_time TIMESTAMPTZ, end_time TIMESTAMPTZ);
  CREATE FUNCTION cron.schedule(a TEXT, b TEXT, c TEXT) RETURNS BIGINT LANGUAGE sql AS $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (a, b, c) RETURNING jobid $$;`);
for (const sql of migrations()) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, RIDER, SUSPENDED, REPORTED, ADMIN] = [1, 2, 3, 4, 6].map(id);
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await rows(sql, params))[0] ?? {})[0];
async function as(role, user, sql, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user ?? ''}'; SET ROLE ${role};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = '';"); }
}
const ok = (m) => console.log(`PASS: ${m}`);

for (const [i, u] of [DRIVER, RIDER, SUSPENDED, REPORTED, ADMIN].entries()) {
  await rows('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await rows('INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [u, 'Test Person', `999999999${i}`]);
  await rows(`INSERT INTO public.ride_members (user_id, display_name, membership_status, terms_accepted_at, terms_version, privacy_consent_at) VALUES ($1, 'Test', $2, now(), 'v1', now())`, [u, u === SUSPENDED ? 'suspended' : 'active']);
}
await rows(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);
await rows('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);
const car = await val(`INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status) VALUES ($1, 'sedan', 'Test', 'Car', 'AP39CD5678', 'White', 'Petrol', 5, 'approved') RETURNING id`, [DRIVER]);
await db.exec('SET session_replication_role = replica;'); // old rows are written directly; the rules for new rides are tested elsewhere
const ride = (status, daysAgo) => val(`INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, seats_offered, status)
  VALUES ($1, $2, 'Test A', 'Test A', 16.5, 80.6, 'Test B', 'Test B', 17.3, 78.4, now() - make_interval(days => $4), now() - make_interval(days => $4) + interval '4 hours', 3, $3) RETURNING id`, [DRIVER, car, status, daysAgo]);
const booking = (r, status, startedHours = null) => val(`INSERT INTO public.ride_bookings (ride_id, passenger_id, seats, status, idempotency_key, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, expires_at, started_at)
  VALUES ($1, $2, 1, $3, gen_random_uuid(), 'Test A', 16.5, 80.6, 'Test B', 17.3, 78.4, 0, 1, now(), now() - make_interval(hours => $4)) RETURNING id`, [r, RIDER, status, startedHours]);
const report = (b, on = null) => rows(`INSERT INTO public.ride_safety_reports (reporter_id, reported_id, booking_id, category, details) VALUES ($1, $2, $3, 'other', 'test report text')`, [RIDER, on, b]);
const file = (owner, status, days, category = 'identity_age') => val(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, status, created_at, reviewed_at)
  VALUES ($1, $2, gen_random_uuid()::text, 'x.jpg', 'image/jpeg', 10, $3, now() - make_interval(days => $4), now() - make_interval(days => $4)) RETURNING id`, [owner, category, status, days]);

// 1. Rides that nobody ended
const forgotten = await ride('IN_PROGRESS', 1);
const inside = await booking(forgotten, 'IN_PROGRESS', 23);
const longRide = await ride('IN_PROGRESS', 1);
const stillOn = await booking(longRide, 'IN_PROGRESS', 2); // started late, so not forgotten
await db.exec('SET session_replication_role = origin;');
await db.query('SELECT public.expire_outdated_rides()');
assert.deepEqual([await val('SELECT status FROM public.rides WHERE id = $1', [forgotten]), await val('SELECT status FROM public.ride_bookings WHERE id = $1', [inside])], ['COMPLETED', 'COMPLETED']);
assert.match(await val('SELECT status_reason FROM public.ride_bookings WHERE id = $1', [inside]), /automatically/);
assert.equal(await val(`SELECT count(*)::int FROM public.ride_notifications WHERE event_type = 'BOOKING_AUTO_CLOSED'`), 2);
assert.equal(await val('SELECT status FROM public.ride_bookings WHERE id = $1', [stillOn]), 'IN_PROGRESS');
await db.query('SELECT public.expire_outdated_rides()');
assert.equal(await val(`SELECT count(*)::int FROM public.ride_notifications WHERE event_type = 'BOOKING_AUTO_CLOSED'`), 2);
ok('a ride that nobody ended is closed 12 hours later with a reason, both people are told once, and a ride that is still on is left alone');

// 2. Chat: 90 days, longer while something is open
await db.exec('SET session_replication_role = replica;');
const chats = {};
for (const [name, days] of [['old', 100], ['recent', 80], ['reported', 100], ['unpaid', 100]]) {
  const b = await booking(await ride('COMPLETED', days), 'COMPLETED');
  await rows(`INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES ($1, $2, 'hello')`, [b, RIDER]);
  chats[name] = b;
}
await report(chats.reported);
await rows(`INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, state, gateway_payment_id) VALUES ($1, $2, $3, 1000, 'refund_due', 'pay_test')`, [chats.unpaid, RIDER, DRIVER]);
await db.exec('SET session_replication_role = origin;');
await db.query('SELECT public.expire_outdated_rides()');
const left = (await rows('SELECT booking_id FROM public.ride_messages')).map((r) => r.booking_id).sort();
assert.deepEqual(left, [chats.recent, chats.reported, chats.unpaid].sort());
ok('chat goes 90 days after the ride, and stays while a report or a payment is open');

// 3. The nightly run
await db.exec('SET session_replication_role = replica;');
await ride('DRAFT', 40); await ride('DRAFT', 5);
const oldRide = await ride('COMPLETED', 100);
const request = (status, days, booked = null) => val(`INSERT INTO public.ride_passenger_requests (passenger_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, desired_departure_at, status, expires_at, updated_at, matched_booking_id)
  VALUES ($1, 'Test A', 'Test A', 16.5, 80.6, 'Test B', 'Test B', 17.3, 78.4, now() - make_interval(days => $3), $2, now(), now() - make_interval(days => $3), $4) RETURNING id`, [DRIVER, status, days, booked]);
await request('EXPIRED', 100); await request('CANCELLED', 10); await request('COMPLETED', 100, chats.reported); // the last one belongs to an open report
const offered = await request('OPEN', 1);
await rows('INSERT INTO public.ride_request_invites (request_id, ride_id) VALUES ($1, $2)', [offered, oldRide]);
await rows(`INSERT INTO public.ride_trip_shares (booking_id, owner_id, token_hash, expires_at) VALUES ($1, $2, sha256('a'), now() - interval '40 days'), ($1, $2, sha256('b'), now())`, [inside, RIDER]);
await rows(`INSERT INTO public.ride_notifications (user_id, event_type, title, body, created_at) VALUES ($1, 'T', 't', 'b', now() - interval '200 days'), ($1, 'T', 't', 'b', now() - interval '100 days')`, [RIDER]);
await rows(`INSERT INTO cron.job_run_details (jobid, status, start_time, end_time) VALUES (1, 'succeeded', now() - interval '20 days', now() - interval '20 days'), (1, 'failed', now(), now())`);
const files = { gone: await file(DRIVER, 'rejected', 100), fresh: await file(DRIVER, 'rejected', 50, 'profile_photo'), valid: await file(DRIVER, 'approved', 300, 'driving_licence'),
  suspended: await file(SUSPENDED, 'rejected', 100), reported: await file(REPORTED, 'replaced', 100), replacedLately: await file(RIDER, 'replaced', 100) };
await file(RIDER, 'pending', 1); // the new copy came yesterday, so the old one waits
await report(null, REPORTED);
await rows(`INSERT INTO storage.objects (bucket_id, name, created_at) VALUES ('ridemate-docs', 'left-over.jpg', now() - interval '2 days'), ('ridemate-docs', 'uploading-now.jpg', now()), ('confirmed-tickets', 'ticket.pdf', now() - interval '2 years')`);
await db.exec('SET session_replication_role = origin;');

const TABLES = ['rides', 'ride_bookings', 'ride_passenger_requests', 'ride_request_invites', 'ride_trip_shares', 'ride_notifications', 'ride_documents', 'ride_messages', 'ride_safety_reports', 'ride_payments', 'ride_verification_audit', 'ride_admin_audit'];
const count = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await val(`SELECT count(*)::int FROM public.${t}`)])));
const before = await count();
const expected = { drafts: 1, offers: 1, requests: 1, trip_links: 1, start_codes: 0, notifications: 1, job_logs: 1 };
assert.deepEqual(await val('SELECT private.run_ride_cleanup()'), { dry_run: true, counts: { ...expected, files: 2 } });
assert.deepEqual(await count(), before);
assert.deepEqual(await val('SELECT public.claim_ride_files()'), [], 'no file is named while the clean-up is off');
ok('it starts as a dry run: it counts what would go, and every table is unchanged');

await assert.rejects(as('authenticated', RIDER, 'SELECT public.preview_ride_cleanup()'), /FORBIDDEN_ROLE/);
await assert.rejects(as('authenticated', RIDER, `SELECT public.set_ride_feature_flag('cleanup_enabled', true, 'I would like to')`), /FORBIDDEN_ROLE/);
for (const f of ['private.run_ride_cleanup(false)', 'public.claim_ride_files()', `public.mark_ride_files_deleted('{}')`, 'public.expire_outdated_rides()']) for (const role of ['authenticated', 'anon']) await assert.rejects(as(role, ADMIN, `SELECT ${f}`), /permission denied/);
await as('authenticated', ADMIN, `SELECT public.set_ride_feature_flag('cleanup_enabled', true, 'Only in this test database')`);
assert.equal((await as('authenticated', ADMIN, 'SELECT public.preview_ride_cleanup() AS r'))[0].r.dry_run, true, 'a preview never deletes, also when the clean-up is on');
before.ride_admin_audit += 1; // the switch itself is in the audit log
assert.deepEqual(await count(), before);
assert.deepEqual(await val('SELECT private.run_ride_cleanup()'), { dry_run: false, counts: expected });
const after = await count();
assert.deepEqual(after, { ...before, rides: before.rides - 1, ride_passenger_requests: before.ride_passenger_requests - 1, ride_request_invites: 0, ride_trip_shares: 1, ride_notifications: before.ride_notifications - 1 });
assert.deepEqual((await val('SELECT private.run_ride_cleanup()')).counts, Object.fromEntries(Object.keys(expected).map((k) => [k, 0])));
ok('switched on by an administrator it deletes exactly the counted rows; bookings, payments, reports, chat under report and audit stay');

const claimed = (await as('service_role', null, 'SELECT public.claim_ride_files() AS r'))[0].r;
assert.deepEqual(claimed.sort(), [await val('SELECT file_path FROM public.ride_documents WHERE id = $1', [files.gone]), 'left-over.jpg'].sort());
await as('service_role', null, 'SELECT public.mark_ride_files_deleted($1)', [claimed]);
assert.equal(await val('SELECT count(*)::int FROM public.ride_documents WHERE file_deleted_at IS NOT NULL'), 1);
assert.equal(await val(`SELECT count(*)::int FROM public.ride_verification_audit WHERE action = 'FILE_DELETED' AND entity_id = $1`, [files.gone]), 1);
await assert.rejects(as('authenticated', ADMIN, `SELECT public.review_ride_document($1, 'approved')`, [files.gone]), /FILE_DELETED|PROFILE_REQUIRED/);
await assert.rejects(rows(`UPDATE public.ride_documents SET status = 'approved' WHERE id = $1`, [files.gone]), /FILE_DELETED/);
ok('only old refused files and half uploads are named; suspended or reported members, new copies, valid papers and tickets are safe');

const board = (await as('authenticated', ADMIN, 'SELECT public.get_ride_cleanup() AS r'))[0].r;
assert.deepEqual([board.enabled, board.runs.length, board.runs[0].counts.files, board.jobs.map((j) => j.name)], [true, 5, 2, ['ridemate-account-actions-every-15-minutes', 'ridemate-clean-up-nightly', 'ridemate-deliveries-every-minute', 'ridemate-health-twice-an-hour', 'ridemate-payment-reminder-daily', 'ridemate-policy-reminder-daily', 'ridemate-reminders-every-15-minutes']]);
assert.equal(board.jobs.find((j) => j.name === 'ridemate-clean-up-nightly').failed, 1);
ok('the administrator sees every run and the state of the scheduled jobs');

// 4. Security over everything that belongs to RideMate
const tables = await rows(`SELECT c.oid::regclass::text AS t, c.relrowsecurity AS rls,
  (SELECT string_agg(r || ' ' || p, ', ') FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p WHERE has_table_privilege(r, c.oid, p)) AS writes,
  has_any_column_privilege('anon', c.oid, 'SELECT') AS anon_reads
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND (n.nspname = 'private' OR (n.nspname = 'public' AND c.relname ~ '^rides?($|_)'))`);
assert.ok(tables.length > 35, `${tables.length} tables`);
const OWN = ['ride_emergency_contacts', 'ride_saved_places', 'ride_saved_routes']; // a member's private lists
assert.deepEqual(tables.filter((t) => !t.rls || /anon/.test(t.writes ?? '') || (t.writes && !OWN.includes(t.t))).map((t) => t.t), [], 'row security on, and no direct writing');
await as('authenticated', DRIVER, `INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ('${DRIVER}', 'My Sister', '9876543210')`);
await assert.rejects(as('authenticated', RIDER, `INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ('${DRIVER}', 'Somebody', '9876543211')`), /row-level security/);
for (const t of OWN) for (const p of await rows(`SELECT coalesce(qual, '') || coalesce(with_check, '') AS rule FROM pg_policies WHERE tablename = $1`, [t])) assert.match(p.rule, /user_id = .*auth\.uid\(\)/);
assert.equal((await as('authenticated', RIDER, 'SELECT * FROM public.ride_emergency_contacts')).length, 0);
assert.equal((await as('authenticated', RIDER, 'DELETE FROM public.ride_emergency_contacts RETURNING id')).length, 0);
assert.deepEqual(tables.filter((t) => t.anon_reads).map((t) => t.t), ['ride_feature_flags']);
const fns = await rows(`SELECT p.proname AS f, p.oid::regprocedure::text AS sig, n.nspname AS schema, coalesce(array_to_string(p.proconfig, ','), '') AS config, p.prosrc AS src, p.pronargs AS args,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS member
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prosecdef AND n.nspname IN ('public', 'private')
    AND (p.proname ~ 'ride|college' OR n.nspname = 'private')`);
assert.deepEqual(fns.filter((f) => !/search_path=/.test(f.config)).map((f) => f.sig), [], 'every privileged function has a fixed search path');
assert.deepEqual(fns.filter((f) => f.schema === 'public' && f.anon).map((f) => f.f).sort(), ['get_popular_ride_routes', 'get_shared_ride_trip']);
const open = fns.filter((f) => f.schema === 'public' && f.member && !/auth\.uid\(\)|require_ride_admin|require_ride_super_admin|require_ride_user|require_ride_member|is_ride_booking_party|lock_ride_booking/.test(f.src)).map((f) => f.f).sort();
// Each of these either gives public facts or asks a private function that checks the caller. A new name here needs a look.
assert.deepEqual(open, ['get_pending_ride_verifications', 'get_popular_ride_routes', 'get_requests_for_ride', 'get_ride_track', 'get_ride_verification_history', 'get_shared_ride_trip', 'request_ride_booking']);
const staff = fns.filter((f) => f.schema === 'public' && f.member && /require_ride_(super_)?admin/.test(f.src));
for (const f of staff) {
  const n = Array.from({ length: f.args }, () => 'NULL').join(', ');
  await assert.rejects(as('authenticated', RIDER, `SELECT public.${f.f}(${n})`), (e) => { assert.match(e.message, /FORBIDDEN_ROLE/, `${f.f}: ${e.message}`); return true; });
}
assert.ok(staff.length > 25, `${staff.length} staff functions`);
ok(`${tables.length} tables and ${fns.length} privileged functions: no direct writing, no open table, ${staff.length} staff functions refuse a member`);
await db.close();
console.log('ALL RIDEMATE CLEAN-UP AND SECURITY TESTS PASSED');
