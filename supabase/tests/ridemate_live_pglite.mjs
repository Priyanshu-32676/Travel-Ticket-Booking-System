// Live tracking in the database: order of positions, the driven road, the live route, who may see it, and what is deleted.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const ok = (m) => console.log(`PASS: ${m}`);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const as = async (user, sql, params, role = 'authenticated') => {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
};
const id = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const [DRIVER, ANITA, BALA, ASKED, STRANGER] = [1, 2, 3, 4, 5].map(id);
for (const u of [DRIVER, ANITA, BALA, ASKED, STRANGER]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name) VALUES ($1, 'Test') ON CONFLICT DO NOTHING`, [u]);
}
await root('UPDATE public.ride_feature_flags SET live_location_enabled = true, public_rides_enabled = true, bookings_enabled = true, maintenance_mode = false WHERE id = 1');

// The rules of offering and booking have tests of their own: here the rows are put in place directly.
await db.exec('SET session_replication_role = replica');
const RIDE = id(7), VEHICLE = id(8);
const fill = async (table, row) => {
  const need = await root(`SELECT column_name c, data_type t, udt_name u FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL AND is_generated = 'NEVER'`, [table]);
  const blank = (t) => (/int|numeric|double|real/.test(t) ? 1 : /time/.test(t) ? new Date().toISOString() : t === 'date' ? '2027-01-01' : t === 'boolean' ? false : t === 'uuid' ? crypto.randomUUID() : t === 'jsonb' ? '{}' : 'sample');
  const all = { ...Object.fromEntries(need.filter((n) => !(n.c in row)).map((n) => [n.c, blank(n.t)])), ...row }, keys = Object.keys(all);
  await root(`INSERT INTO public.${table} (${keys.join()}) VALUES (${keys.map((_, i) => `$${i + 1}`).join()})`, keys.map((k) => all[k]));
};
const at = (m) => new Date(Date.now() + m * 60000).toISOString();
await fill('ride_vehicles', { id: VEHICLE, owner_id: DRIVER, vehicle_type: 'sedan', registration_number: 'AP39AB1234', registered_seating_capacity: 5, fuel_type: 'petrol' });
await fill('rides', { id: RIDE, ride_reference: 'RM-1', rider_id: DRIVER, vehicle_id: VEHICLE, pickup_lat: 16.5, pickup_lon: 80.6, destination_lat: 16.5, destination_lon: 80.8, pickup_state: 'Andhra Pradesh', destination_state: 'Andhra Pradesh', departure_at: at(10), estimated_arrival_at: at(60), seats_offered: 3, existing_occupants: 1, status: 'PUBLISHED', visibility: 'PUBLIC', luggage_allowance: 'small' });
await root(`INSERT INTO public.ride_route_geometry (ride_id, route_line, is_provisional) VALUES ($1, 'LINESTRING(80.6 16.5, 80.7 16.5, 80.8 16.5)', false)`, [RIDE]);
const book = (n, who, status, from, to, a, b) => fill('ride_bookings', { id: id(n), booking_reference: `RB-${n}`, ride_id: RIDE, passenger_id: who, seats: 1, pickup_name: 'Start gate', drop_name: 'End gate', pickup_lat: 16.5, pickup_lon: a, drop_lat: 16.5, drop_lon: b, from_fraction: from, to_fraction: to, status, idempotency_key: crypto.randomUUID(), expires_at: at(60), payment_timing: 'before' });
await book(2, ANITA, 'CONFIRMED', 0.1, 0.9, 80.62, 80.78); await book(3, BALA, 'CONFIRMED', 0.4, 0.6, 80.68, 80.72); await book(4, ASKED, 'REQUESTED', 0.2, 0.7, 80.64, 80.74);
await db.exec('SET session_replication_role = origin');

const fix = (o) => ({ lat: 16.5, lon: 80.601, accuracy: 9, speed: 11, heading: 90, still: false, seq: 1, age_ms: 200, ...o });
const share = async (f, trail = [], who = DRIVER) => (await as(who, 'SELECT public.share_ride_position($1, $2, $3) r', [RIDE, f, JSON.stringify(trail)]))[0].r;
const track = async (who) => (await as(who, 'SELECT public.get_ride_track($1) r', [RIDE]))[0]?.r ?? null;
const later = (s) => root(`UPDATE public.ride_live_locations SET updated_at = updated_at - make_interval(secs => $1)`, [s]);
const stored = async () => (await root('SELECT lat, lon, seq::int, speed_mps, heading, still, round(extract(epoch FROM updated_at - recorded_at) * 1000)::int age FROM public.ride_live_locations'))[0];

assert.deepEqual(await share(fix({ seq: 10 })), { accepted: true, seq: 10, route_version: null });
assert.deepEqual(await stored(), { lat: 16.5, lon: 80.601, seq: 10, speed_mps: 11, heading: 90, still: false, age: 200 });
assert.equal((await share(fix({ seq: 11 }))).why, 'soon');
await later(3);
assert.equal((await share(fix({ seq: 12, lon: 80.602 }))).accepted, true);
ok('a position is kept with its speed, direction, number and the time the phone measured it');

await later(3);
assert.deepEqual(await share(fix({ seq: 11, lon: 80.6015 })), { accepted: false, why: 'old', seq: 12 });
assert.equal((await share(fix({ seq: 13, age_ms: 40000 }))).why, 'late');
assert.equal((await share(fix({ seq: 13, lat: 17.5 }))).why, 'jump');
assert.equal((await stored()).lon, 80.602);
for (const bad of [{ lat: null }, { lat: 0, lon: 0 }, { lat: 99 }, { seq: null }]) await assert.rejects(() => share(fix({ seq: 20, ...bad })), /VALIDATION_ERROR/);
await assert.rejects(() => share(fix({ seq: 20 }), Array(301).fill([16.5, 80.6, 0])), /VALIDATION_ERROR/);
assert.equal((await share(fix({ seq: 14, speed: 500, heading: 360 }))).accepted, true);
assert.deepEqual([(await stored()).speed_mps, (await stored()).heading], [null, 0]);
ok('an older, late, impossible or broken position never replaces the one that is shown');

// The line was cut for a minute: the places of that minute arrive with the next position, once.
await later(3);
const missed = [[16.5, 80.603, 60000], [16.5, 80.606, 40000], [16.5, 80.609, 20000]];
await share(fix({ seq: 15, lon: 80.611 }), missed); await later(3); await share(fix({ seq: 16, lon: 80.612 }), missed);
assert.ok((await track(DRIVER)).trail.length <= 6);
assert.deepEqual((await track(ANITA)).trail.slice(0, 3).map((p) => p[1]), [80.603, 80.606, 80.609]);
ok('places passed without a connection are added to the driven road, in order and once');

const begin = async (reason = 'deviation', driver = DRIVER) => (await as('', 'SELECT public.begin_live_route($1, $2, $3) r', [RIDE, driver, reason], 'service_role'))[0].r;
const finish = async (line, reason = 'deviation') => (await as('', 'SELECT public.finish_live_route($1, $2, $3) r', [RIDE, reason, { line, steps: [], distance_meters: 900, duration_seconds: 90 }], 'service_role'))[0].r;
let go = await begin('start');
assert.deepEqual([go.state, go.from, go.heading], ['go', [16.5, 80.612], 90]);
assert.deepEqual(go.stops.map((s) => s[1]), [80.62, 80.68, 80.72, 80.78, 80.8]); // who waits and who gets off, in the order of the road. Not the request without an answer
assert.deepEqual(go.planned, [[80.6, 16.5], [80.8, 16.5]]); // without the points that change nothing
assert.equal((await begin()).state, 'wait');
assert.equal((await track(ANITA)).route, null); // asked for, but not there yet
assert.equal((await finish([[16.5, 80.612], [16.5, 80.8]], 'start')).version, 1);
await root(`UPDATE public.ride_live_routes SET tried_at = now() - interval '20 seconds'`);
await root(`UPDATE public.ride_bookings SET status = 'IN_PROGRESS' WHERE id = $1`, [id(2)]);
go = await begin();
assert.deepEqual([go.stops.map((s) => s[1]), go.planned], [[80.68, 80.72, 80.78, 80.8], null]);
await finish([[16.51, 80.612], [16.51, 80.7], [16.5, 80.8]]);
for (const who of [DRIVER, ANITA, BALA]) { const t = await track(who); assert.deepEqual([t.route.version, t.route.reason, t.route.line.length, t.position.seq], [2, 'deviation', 3, 16]); assert.equal(t.route.tries, undefined); }
assert.equal(await finish([[16.5, 80.6]]), null);
ok('a new route starts at the shared place, leads over everybody who is left, and is the same for the driver and all passengers');

await root(`UPDATE public.ride_live_routes SET tries = 150`);
assert.equal((await begin()).retry_after, 3600);
await root(`UPDATE public.ride_live_routes SET tries = 3, tried_at = now() - interval '20 seconds'`);
await later(60);
assert.equal((await begin()).state, 'no_position');
for (const reason of ['other', null]) await assert.rejects(() => begin(reason), /VALIDATION_ERROR/);
await assert.rejects(() => begin('start', ANITA), /NOT_FOUND/);
ok('the map service is asked at most every 12 seconds and 150 times a ride, and never for an old place');

for (const who of [ASKED, STRANGER]) {
  assert.equal(await track(who), null);
  for (const t of ['ride_live_locations', 'ride_live_routes', 'ride_live_points']) assert.equal((await as(who, `SELECT count(*)::int n FROM public.${t}`).catch(() => [{ n: 0 }]))[0].n, 0);
  await assert.rejects(() => share(fix({ seq: 99 }), [], who), /NOT_FOUND/);
}
assert.equal((await as(BALA, 'SELECT count(*)::int n FROM public.ride_live_routes'))[0].n, 1);
await assert.rejects(() => share(fix({ seq: 99 }), [], ANITA), /NOT_FOUND/); // a passenger cannot move the vehicle
for (const sql of ['SELECT * FROM public.ride_live_points', `SELECT public.begin_live_route('${RIDE}', '${DRIVER}', 'start')`, `SELECT public.finish_live_route('${RIDE}', 'start', '{}')`, `UPDATE public.ride_live_routes SET version = 9`, `INSERT INTO public.ride_live_points VALUES ('${RIDE}', now(), 1, 1)`]) await assert.rejects(() => as(DRIVER, sql), /permission denied/);
for (const sql of [`SELECT public.get_ride_track('${RIDE}')`, 'SELECT * FROM public.ride_live_routes', `SELECT public.share_ride_position('${RIDE}', '{}')`]) await assert.rejects(() => as('', sql, [], 'anon'), /permission denied/);
ok('only the driver moves the vehicle; only the driver and confirmed passengers see it; nobody writes around the rules');

// A page that was opened before this change still works.
await as(DRIVER, `SELECT public.update_ride_location($1, 16.5, 80.62, 12)`, [RIDE]);
assert.deepEqual([(await stored()).seq, (await stored()).lon, (await stored()).heading], [17, 80.62, null]);
const count = async () => (await root(`SELECT (SELECT count(*) FROM public.ride_live_locations)::int a, (SELECT count(*) FROM public.ride_live_points)::int b, (SELECT count(*) FROM public.ride_live_routes)::int c`))[0];
assert.ok((await count()).b > 0);
await as(DRIVER, `SELECT public.stop_ride_location($1)`, [RIDE]);
assert.deepEqual(await count(), { a: 0, b: 0, c: 0 });
ok('when sharing stops, the position, the driven road and the live route are deleted');

await share(fix({ seq: 1 }), [[16.5, 80.6, 5000]]); await begin('start'); await finish([[16.5, 80.6], [16.5, 80.8]]);
await root(`UPDATE public.ride_feature_flags SET live_location_enabled = false WHERE id = 1`);
assert.equal(await track(DRIVER), null);
await assert.rejects(() => share(fix({ seq: 2 })), /FEATURE_DISABLED/);
await root(`UPDATE public.ride_feature_flags SET live_location_enabled = true WHERE id = 1`);
await root(`UPDATE public.rides SET status = 'IN_PROGRESS' WHERE id = $1`, [RIDE]);
for (const n of [2, 3]) await root(`SELECT private.set_ride_booking_status($1, 'COMPLETED')`, [id(n)]);
assert.equal((await root('SELECT status FROM public.rides WHERE id = $1', [RIDE]))[0].status, 'COMPLETED');
assert.deepEqual(await count(), { a: 0, b: 0, c: 0 });
await assert.rejects(() => share(fix({ seq: 3 })), /INVALID_STATUS/);
assert.equal(await finish([[16.5, 80.6], [16.5, 80.8]]), null); // an answer of the map service that comes too late
assert.equal(await track(ANITA), null);
ok('when the ride ends everything is deleted at once, and nothing can be shared or written any more');
process.exit(0);
