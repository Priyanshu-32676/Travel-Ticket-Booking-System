// Double-booking checks with real parallel connections (PGlite has only one).
// Needs a throwaway local Postgres with PostGIS; it creates and drops its own database there.
//   RIDEMATE_TEST_PG="-h /tmp/pg -U postgres" node supabase/tests/ridemate_concurrency.mjs
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { BOOTSTRAP, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const conn = (process.env.RIDEMATE_TEST_PG || '').split(' ').filter(Boolean);
if (!conn.length) throw new Error('Set RIDEMATE_TEST_PG to a throwaway local server');
if (!/^(\/|localhost$|127\.0\.0\.1$)/.test(conn[conn.indexOf('-h') + 1] || '')) throw new Error('Refusing to run: local servers only');
const DB = `ridemate_test_${process.pid}`;

function psql(sql, db = DB) {
  return new Promise((resolve) => {
    const p = spawn('psql', [...conn, '-d', db, '-XqAt', '-v', 'ON_ERROR_STOP=1']);
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ ok: code === 0, out: out.trim(), err }));
    p.stdin.on('error', () => {}); // psql may exit first; its own message says why
    p.stdin.end(sql);
  });
}
const must = async (sql, db) => { const r = await psql(sql, db); assert.ok(r.ok, r.err); return r.out; };
// All sessions wait for the same instant, so the calls really collide.
const race = async (calls) => {
  const at = Number(await must('SELECT extract(epoch FROM clock_timestamp()) + 2'));
  return Promise.all(calls.map(([user, expr]) => psql(`SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;
    SELECT pg_sleep(greatest(0, ${at} - extract(epoch FROM clock_timestamp())));
    SELECT ${expr};`)));
};
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RIDES = [901, 902, 903, 904].map(uid);
const book = (ride, key, half = 'full') => {
  const [a, b] = { full: [0, 1], first: [0, 0.4], second: [0.6, 1] }[half];
  return `public.request_ride_booking('${ride}', 1, 'Pickup', 17.0, ${80 - a}, 'Drop', 17.0, ${80 - b}, NULL, '${uid(key)}')`;
};
const confirmed = async (ride) => Number(await must(`SELECT count(*) FROM public.ride_bookings WHERE ride_id = '${ride}' AND status = 'CONFIRMED'`));

await must(`CREATE DATABASE ${DB}`, 'postgres');
try {
  const roles = await must(`SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')`);
  await must(roles === '3' ? BOOTSTRAP.replace(/CREATE ROLE \w+ NOLOGIN;/g, '') : BOOTSTRAP);
  // One transaction per file, as the Supabase CLI applies them.
  await must(migrations().map((m) => `BEGIN;\n${m}\nCOMMIT;`).join('\n'));
  await must(`
    INSERT INTO auth.users (id, email, email_confirmed_at)
      SELECT ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, n || '@example.com', now() FROM generate_series(1, 40) n;
    INSERT INTO public.profiles (id, full_name, phone) SELECT id, 'Test Member', '9999999999' FROM auth.users ON CONFLICT (id) DO UPDATE SET phone = EXCLUDED.phone;
    INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, phone_verified_at, terms_accepted_at, terms_version, privacy_consent_at)
      SELECT id, 'Test Member', 'active', 'approved', now(), now(), now(), 'v1', now() FROM auth.users;
    UPDATE public.ride_feature_flags SET membership_enabled = true, public_rides_enabled = true, bookings_enabled = true;
    INSERT INTO public.ride_vehicles (id, owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status)
      VALUES ('${uid(800)}', '${uid(1)}', 'sedan', 'Maruti', 'Dzire', 'AP39CD5678', 'White', 'Petrol', 5, 'approved');
    ${Array.from({ length: 40 }, (_, i) => memberPapers(uid(i + 1))).join('\n')}
    ${licence(uid(1))} ${vehiclePapers(uid(1), uid(800))}
    INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address,
        destination_lat, destination_lon, departure_at, estimated_arrival_at, existing_occupants, seats_offered, max_detour_meters, status, instant_booking)
      SELECT r.id, '${uid(1)}', '${uid(800)}', 'Start', 'Start', 17, 80, 'End', 'End', 17, 79, r.dep, r.dep + interval '3 hours', 1, 2, 1000, 'PUBLISHED', r.instant
      FROM (VALUES ('${RIDES[0]}'::uuid, now() + interval '1 day', true), ('${RIDES[1]}'::uuid, now() + interval '3 days', true),
        ('${RIDES[2]}'::uuid, now() + interval '3 days 1 hour', true), ('${RIDES[3]}'::uuid, now() + interval '6 days', false)) r(id, dep, instant);
    INSERT INTO public.ride_route_geometry (ride_id, route_line)
      SELECT id, extensions.ST_GeogFromText('LINESTRING(80 17, 79 17)') FROM public.rides;`);

  // 24 people, two seats, but each half of the route can be sold separately.
  let r = await race(Array.from({ length: 24 }, (_, i) => [uid(i + 2), book(RIDES[0], 100 + i, ['first', 'second', 'full'][i % 3])]));
  const peak = await must(`SELECT max(s) FROM (SELECT (SELECT sum(seats) FROM public.ride_bookings b WHERE b.ride_id = '${RIDES[0]}' AND b.status = 'CONFIRMED'
    AND b.from_fraction <= p AND b.to_fraction > p) s FROM generate_series(0, 0.99, 0.01) p) x`);
  assert.equal(peak, '2');
  assert.ok(r.filter((x) => !x.ok).every((x) => /SEATS_UNAVAILABLE/.test(x.err)), r.find((x) => !x.ok && !/SEATS_UNAVAILABLE/.test(x.err))?.err);
  assert.equal(r.filter((x) => x.ok).length, await confirmed(RIDES[0]));
  console.log(`PASS: 24 parallel bookings never exceed 2 seats on any section (${r.filter((x) => x.ok).length} confirmed)`);

  r = await race(Array.from({ length: 10 }, () => [uid(30), book(RIDES[1], 200)]));
  assert.ok(r.every((x) => x.ok), r.find((x) => !x.ok)?.err);
  assert.equal(await confirmed(RIDES[1]), 1);
  console.log('PASS: the same request sent 10 times at once makes one booking');

  r = await race([[uid(31), book(RIDES[1], 300)], [uid(31), book(RIDES[2], 301)]]);
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.match(r.find((x) => !x.ok).err, /TIME_CONFLICT/);
  console.log('PASS: one person cannot take two overlapping rides at the same moment');

  for (let i = 0; i < 6; i += 1) await must(`SET request.jwt.claim.sub = '${uid(32 + i)}'; SET ROLE authenticated; SELECT ${book(RIDES[3], 400 + i)};`);
  const ids = (await must(`SELECT id FROM public.ride_bookings WHERE ride_id = '${RIDES[3]}'`)).split('\n');
  r = await race(ids.map((b) => [uid(1), `public.respond_ride_booking('${b}', true)`]));
  assert.equal(r.filter((x) => x.ok).length, 2);
  assert.equal(await confirmed(RIDES[3]), 2);
  console.log('PASS: accepting six requests at once fills only the two seats');

  // A driver offers one free seat to two people. Both accept, and one of them taps ten times.
  const offer = async (request, passenger, ride) => must(`INSERT INTO public.ride_passenger_requests (id, passenger_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, desired_departure_at, required_seats, flex_minutes, expires_at)
      SELECT '${request}', '${passenger}', 'Pickup', 'Pickup', 17, 80, 'Drop', 'Drop', 17, 79, r.departure_at, 1, 60, r.departure_at + interval '2 hours' FROM public.rides r WHERE r.id = '${ride}';
    INSERT INTO public.ride_request_invites (request_id, ride_id) VALUES ('${request}', '${ride}');`);
  const newRide = async (id, days, status = 'PUBLISHED', seats = 1, minutes = 0) => must(`INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon,
      departure_at, estimated_arrival_at, existing_occupants, seats_offered, max_detour_meters, status, instant_booking, pickup_state, destination_state, route_duration_seconds)
    VALUES ('${id}', '${uid(1)}', '${uid(800)}', 'Start', 'Start', 17, 80, 'End', 'End', 17, 79, date_trunc('hour', now()) + interval '${days} days ${minutes} minutes', date_trunc('hour', now()) + interval '${days} days 3 hours ${minutes} minutes', 1, ${seats}, 1000, '${status}', true, 'test state', 'test state', 10800);
    INSERT INTO public.ride_route_geometry (ride_id, route_line) VALUES ('${id}', extensions.ST_GeogFromText('LINESTRING(80 17, 79 17)'));`);
  const [R5, R6, R7, R8, R9] = [905, 906, 907, 908, 909].map(uid);
  await newRide(R5, 9);
  await offer(uid(701), uid(2), R5); await offer(uid(702), uid(3), R5);
  const take = (u, q, k) => [uid(u), `public.accept_ride_invite('${uid(q)}', '${R5}', '${uid(k)}')`];
  r = await race([...Array.from({ length: 10 }, (_, i) => take(2, 701, 500 + i)), take(3, 702, 520)]);
  assert.equal(await confirmed(R5), 1, r.map((x) => x.err).join('\n'));
  assert.equal(await must(`SELECT count(*) FROM public.ride_passenger_requests WHERE status = 'MATCHED'`), '1');
  assert.ok(r.filter((x) => !x.ok).every((x) => /SEATS_UNAVAILABLE|no longer/.test(x.err)), r.find((x) => !x.ok && !/SEATS_UNAVAILABLE|no longer/.test(x.err))?.err);
  assert.ok([1, 10].includes(r.filter((x) => x.ok).length));
  console.log('PASS: two people accept the last offered seat at once, one of them ten times: one booking');

  await must(`INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by) VALUES ('test state', true, true, true, true, 'test', '${uid(1)}')`);
  await newRide(R6, 12, 'DRAFT'); await newRide(R7, 12, 'DRAFT', 1, 30);
  r = await race([[uid(1), `public.publish_ride('${R6}')`], [uid(1), `public.publish_ride('${R7}')`]]);
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.match(r.find((x) => !x.ok).err, /TIME_CONFLICT/);
  console.log('PASS: two overlapping rides published at the same moment: one is refused');

  // The driver moves a ride while a passenger, who already has a ride close to it, books it. Whoever comes first wins and no overlap is left.
  await newRide(R8, 15); await newRide(R9, 15, 'PUBLISHED', 1, 200);
  await must(`INSERT INTO public.ride_vehicles (id, owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status)
      VALUES ('${uid(801)}', '${uid(40)}', 'sedan', 'Maruti', 'Dzire', 'AP39CD9999', 'White', 'Petrol', 5, 'approved');
    ${licence(uid(40))} ${vehiclePapers(uid(40), uid(801))}
    UPDATE public.rides SET rider_id = '${uid(40)}', vehicle_id = '${uid(801)}' WHERE id = '${R9}'`);
  await must(`SET request.jwt.claim.sub = '${uid(5)}'; SET ROLE authenticated; SELECT ${book(R9, 600)};`);
  r = await race([[uid(5), book(R8, 601)], [uid(1), `public.update_ride('${R8}', (SELECT date_trunc('hour', now()) + interval '15 days 1 hour'))`]]);
  assert.ok(r.every((x) => x.ok || /TIME_CONFLICT|TRY_AGAIN|30 minutes/.test(x.err)), r.find((x) => !x.ok)?.err);
  assert.equal(await must(`SELECT count(*) FROM public.ride_bookings a JOIN public.rides ra ON ra.id = a.ride_id JOIN public.ride_bookings b ON b.passenger_id = a.passenger_id AND b.id > a.id JOIN public.rides rb ON rb.id = b.ride_id
    WHERE a.status = 'CONFIRMED' AND b.status = 'CONFIRMED' AND a.passenger_id = '${uid(5)}' AND tstzrange(ra.departure_at, ra.estimated_arrival_at) && tstzrange(rb.departure_at, rb.estimated_arrival_at)`), '0');
  console.log('PASS: changing the time and booking at the same moment never leaves a passenger with two rides at once');
} finally {
  await psql(`DROP DATABASE ${DB} WITH (FORCE)`, 'postgres');
}
