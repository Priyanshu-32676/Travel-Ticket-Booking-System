// RideMate booking, privacy, start-code, chat, review and admin rules.
// Every call runs as the real `authenticated` role, so missing grants and RLS gaps fail here.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, CHITRA, OUTSIDER, ADMIN] = [1, 2, 3, 4, 5, 6].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, sql, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('RESET ROLE;'); }
}
const call = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params))[0]?.r;
const fails = (user, expr, re, params) => assert.rejects(() => call(user, expr, params), re);
const ok = (m) => console.log(`PASS: ${m}`);

for (const [u, n] of [[DRIVER, 'Dev Kumar'], [ANITA, 'Anita Rao'], [BALA, 'Bala S'], [CHITRA, 'Chitra N'], [OUTSIDER, 'Omar Z'], [ADMIN, 'Admin One']]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root('INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone', [u, n, '9999999999']);
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);

// --- Admin controls
await fails(ADMIN, `public.set_ride_feature_flag('membership_enabled', true, 'Approved for pilot testing')`, /FORBIDDEN_ROLE/);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);
await fails(DRIVER, `public.set_ride_feature_flag('membership_enabled', true, 'Approved for pilot testing')`, /FORBIDDEN_ROLE/);
await fails(ADMIN, `public.set_ride_feature_flag('no_such_switch', true, 'ok')`, /VALIDATION_ERROR/);
const flags = await root('SELECT * FROM public.ride_feature_flags');
assert.ok(['bookings_enabled', 'chat_enabled', 'live_location_enabled', 'public_rides_enabled'].every((f) => flags[0][f] === false));
for (const f of ['membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled']) {
  await call(ADMIN, `public.set_ride_feature_flag('${f}', true, 'Approved for pilot testing')`);
}
ok('features start off; only a designated reviewer can switch them, with a recorded reason');

for (const u of [DRIVER, ANITA, BALA, CHITRA, OUTSIDER]) {
  await call(u, `public.register_ride_member($1, 'v1', true, true)`, [(await root('SELECT full_name FROM public.profiles WHERE id = $1', [u]))[0].full_name]);
  if (u === DRIVER) await fails(ADMIN, `public.review_ride_membership('${u}', 'active', 'ok')`, /IDENTITY_REQUIRED/);
  await db.exec(memberPapers(u));
  // A confirmed phone is part of the membership now, so approval without it is refused.
  await root('UPDATE public.ride_members SET phone_verified_at = NULL WHERE user_id = $1', [u]);
  await fails(ADMIN, `public.review_ride_membership('${u}', 'active', 'ok')`, /ITEMS_REQUIRED: Still missing: phone number/);
  await call(ADMIN, `public.confirm_ride_member_phone('${u}', 'Called and matched')`);
  assert.equal((await call(u, 'public.get_ride_eligibility()')).passenger_eligible, false);
  await call(ADMIN, `public.review_ride_membership('${u}', 'active', 'ok')`);
}
assert.equal((await call(ANITA, 'public.get_ride_eligibility()')).passenger_eligible, true);
await fails(ANITA, `public.confirm_ride_member_phone('${ANITA}', 'myself please')`, /FORBIDDEN_ROLE/);
ok('members become eligible only after a reviewer confirms the phone number and approves the membership');

// --- Publishing. Vijayawada -> Hyderabad, passing Suryapet and Nalgonda side.
const P = { vja: [16.5062, 80.648], sur: [17.14, 79.62], nal: [17.2, 79.2], hyd: [17.385, 78.4867] };
const line = [P.vja, [16.85, 80.1], P.sur, P.nal, P.hyd];
const reg = async (type, no, cap) => (await call(DRIVER, `public.register_ride_vehicle('${type}', 'Maruti', 'Dzire', '${no}', 'White', 'Petrol', ${cap})`)).vehicle_id;
const car = await reg('sedan', 'AP39CD5678', 5);
const bike = await reg('motorcycle', 'AP39AB1234', 2);

async function draft({ vehicle = car, seats = 2, hours = 5, instant = false } = {}) {
  const r = await call(DRIVER, `public.create_ride($1, 'Benz Circle', 'Benz Circle, Vijayawada', $2, $3, 'Ameerpet', 'Ameerpet, Hyderabad', $4, $5,
    now() + make_interval(mins => $6), 1, $7, 1000, 'PUBLIC', true)`, [vehicle, ...P.vja, ...P.hyd, Math.round(hours * 60), seats]);
  await call(DRIVER, 'public.configure_ride($1, $2, $3)', [r.ride_id, { coordinates: line, duration_seconds: 16200 },
    { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', instant_booking: instant, luggage_allowance: 'medium' }]);
  return r.ride_id;
}
await cacheRoute(db, line);
await fails(DRIVER, `public.create_ride('${car}', 'A', 'A', 16.5, 80.6, 'B', 'B', 17.3, 78.4, now() + interval '5 hours', 1, 2)`, /FORBIDDEN_VEHICLE/);
await root(`UPDATE public.ride_vehicles SET verification_status = 'approved'`); // even then the papers below are asked for
const ride = await draft();
// The browser cannot supply its own route or its own distance.
await call(DRIVER, 'public.configure_ride($1, $2, $3)', [ride, { coordinates: [P.hyd, P.vja], duration_seconds: 60 }, { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', luggage_allowance: 'medium' }]);
assert.deepEqual((await root('SELECT route_distance_meters d, route_duration_seconds s FROM public.rides WHERE id = $1', [ride]))[0], { d: 275000, s: 16200 });
assert.equal((await root('SELECT is_provisional p FROM public.ride_route_geometry WHERE ride_id = $1', [ride]))[0].p, false);
const viaSuryapet = { stops: [{ name: 'Suryapet', address: 'Suryapet, Telangana', lat: P.sur[0], lon: P.sur[1] }], pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', luggage_allowance: 'medium' };
await assert.rejects(() => call(DRIVER, 'public.configure_ride($1, NULL, $2)', [ride, viaSuryapet]), /ROUTE_REQUIRED/);
await cacheRoute(db, line, { waypoints: [P.vja, P.sur, P.hyd] });
await call(DRIVER, 'public.configure_ride($1, NULL, $2)', [ride, viaSuryapet]);
assert.equal((await as(DRIVER, 'SELECT stop_name FROM public.ride_stops WHERE ride_id = $1', [ride]))[0].stop_name, 'Suryapet');
await assert.rejects(() => call(DRIVER, 'public.configure_ride($1, NULL, $2)', [ride, { stops: 'x' }]), /VALIDATION_ERROR/);
await assert.rejects(() => call(ANITA, 'public.configure_ride($1, $2, $3)', [ride, { coordinates: line, duration_seconds: 16200 }, {}]), /NOT_FOUND/);
await fails(DRIVER, `public.publish_ride('${ride}')`, /DRIVER_NOT_READY/);
await db.exec(licence(DRIVER));
const approveCar = (v) => call(ADMIN, `public.review_ride_vehicle('${v}', 'approved', 'ok')`);
await db.exec(vehiclePapers(DRIVER, car, { only: ['rc', 'pollution', 'front', 'rear', 'side'] }));
await db.exec(vehiclePapers(DRIVER, car, { only: ['insurance'], days: -1 }));
await root(`UPDATE public.ride_vehicles SET verification_status = 'pending' WHERE id = $1`, [car]);
await assert.rejects(() => approveCar(car), /ITEMS_REQUIRED: Still missing: insurance/);
await root(`UPDATE public.ride_vehicles SET verification_status = 'approved' WHERE id = $1`, [car]);
await fails(DRIVER, `public.publish_ride('${ride}')`, /DRIVER_NOT_READY/);
await root(`UPDATE public.ride_vehicles SET verification_status = 'pending'`);
await db.exec(vehiclePapers(DRIVER, car, { only: ['insurance'] }));
await db.exec(vehiclePapers(DRIVER, bike));
for (const v of [car, bike]) await approveCar(v);
await fails(DRIVER, `public.publish_ride('${ride}')`, /REGION_DISABLED/);
await call(ADMIN, `public.set_ride_region('Andhra Pradesh', true, true, true, true, 'Pilot approved by counsel')`);
await call(ADMIN, `public.set_ride_region('Telangana', true, false, true, true, 'Pilot approved by counsel')`);
await call(DRIVER, `public.publish_ride('${ride}')`);
ok('publishing needs approved in-date licence, RC and insurance, a matching route and an open region');

const bikeRide = await draft({ vehicle: bike, seats: 1, hours: 40 });
await fails(DRIVER, `public.publish_ride('${bikeRide}')`, /REGION_DISABLED/);
const clash = await draft({ hours: 6 });
await fails(DRIVER, `public.publish_ride('${clash}')`, /TIME_CONFLICT/);
ok('vehicle type is checked per state; a driver cannot publish overlapping rides');

// --- Search
const search = async (u, a, b, seats = 1, radius = 5000) => (await as(u,
  `SELECT public.get_matching_rides($1, $2, $3, $4, now() + interval '5 hours', $5, $6) AS r`, [...a, ...b, seats, radius])).map((x) => x.r);
const [hit] = await search(ANITA, P.vja, P.nal);
assert.equal(hit.ride_id, ride);
assert.equal(hit.driver.name, 'Dev');
assert.equal(hit.masked_registration, 'AP39 ** 5678');
assert.ok(!JSON.stringify(hit).includes('AP39CD5678') && !JSON.stringify(hit).includes('80.648') && !JSON.stringify(hit).includes('Kumar'));
assert.equal((await search(ANITA, P.nal, P.vja)).length, 0);
assert.equal((await search(ANITA, P.vja, [15.8, 78.0])).length, 0);
assert.equal((await search(DRIVER, P.vja, P.nal)).length, 0);
assert.equal((await search(ANITA, P.vja, P.nal, 3)).length, 0);
ok('part-route matches work in the right direction only and hide exact location, surname and number plate');

const details = await call(ANITA, `public.get_ride_details('${ride}')`);
assert.equal(details.pickup_lat, 16.51);
assert.equal(details.is_owner, false);

// --- Booking
const key = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const book = (u, r, a, b, seats, k) => call(u, `public.request_ride_booking($1, $2, 'Pickup', $3, $4, 'Drop', $5, $6, NULL, $7)`, [r, seats, ...a, ...b, k]);
await assert.rejects(() => book(ANITA, ride, P.vja, P.sur, 1, key(1)), /FEATURE_DISABLED/);
await call(ADMIN, `public.set_ride_feature_flag('bookings_enabled', true, 'Approved for pilot testing')`);
const a1 = await book(ANITA, ride, P.vja, P.sur, 2, key(1));
assert.equal(a1.status, 'REQUESTED');
assert.equal((await book(ANITA, ride, P.vja, P.sur, 2, key(1))).booking_id, a1.booking_id);
await assert.rejects(() => book(ANITA, ride, P.vja, P.sur, 1, key(2)), /ALREADY_BOOKED/);
await assert.rejects(() => book(DRIVER, ride, P.vja, P.sur, 1, key(3)), /own ride/);
await assert.rejects(() => book(BALA, ride, P.sur, P.vja, 1, key(4)), /ROUTE_MISMATCH/);
await assert.rejects(() => book(BALA, ride, P.vja, P.hyd, 3, key(5)), /SEATS_UNAVAILABLE/);
await fails(ANITA, `public.respond_ride_booking('${a1.booking_id}', true)`, /FORBIDDEN/);
await fails(OUTSIDER, `public.respond_ride_booking('${a1.booking_id}', true)`, /NOT_FOUND/);
const b1 = await book(BALA, ride, P.vja, P.hyd, 1, key(6));
await call(DRIVER, `public.respond_ride_booking('${a1.booking_id}', true)`);
await fails(DRIVER, `public.respond_ride_booking('${b1.booking_id}', true)`, /SEATS_UNAVAILABLE/);
const c1 = await book(CHITRA, ride, P.nal, P.hyd, 2, key(7));
await call(DRIVER, `public.respond_ride_booking('${c1.booking_id}', true)`);
await fails(DRIVER, `public.update_ride('${ride}', NULL, 1)`, /Invalid offered seats/);
ok('seats are counted per route section: a full first half does not block the second half, and retries never double book');

// --- Privacy between participants
const mine = async (u, asRole = 'passenger') => (await as(u, `SELECT public.get_my_ride_bookings('${asRole}') AS r`)).map((x) => x.r);
assert.equal((await mine(ANITA))[0].registration, 'AP39CD5678');
assert.equal((await mine(BALA))[0].registration, 'AP39 ** 5678');
const forDriver = await mine(DRIVER, 'driver');
assert.equal(forDriver.find((x) => x.id === b1.booking_id).pickup_lat, null);
assert.equal(forDriver.find((x) => x.id === a1.booking_id).pickup_lat, P.vja[0]);
assert.equal((await mine(OUTSIDER)).length, 0);
assert.equal((await as(OUTSIDER, `SELECT public.get_my_ride_bookings('passenger', '${a1.booking_id}') AS r`)).length, 0);
for (const t of ['ride_bookings', 'ride_start_codes', 'ride_reviews', 'ride_safety_reports', 'ride_admin_audit', 'ride_blocks', 'ride_regions', 'ride_booking_events']) {
  await assert.rejects(() => as(ANITA, `SELECT * FROM public.${t}`), /permission denied/);
}
await assert.rejects(() => as(ANITA, `INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES ('${a1.booking_id}', '${DRIVER}', 'fake')`), /permission denied/);
await db.exec('SET ROLE anon');
await assert.rejects(() => db.query('SELECT public.get_my_ride_bookings()'), /permission denied/);
await db.exec('RESET ROLE');
ok('exact pickup and number plate appear only after confirmation; tables are closed to direct access');

// --- Chat
await fails(ANITA, `public.send_ride_message('${a1.booking_id}', 'Hello')`, /FEATURE_DISABLED/);
await call(ADMIN, `public.set_ride_feature_flag('chat_enabled', true, 'Approved for pilot testing')`);
await call(ANITA, `public.send_ride_message('${a1.booking_id}', 'Hello')`);
await fails(OUTSIDER, `public.send_ride_message('${a1.booking_id}', 'Hi')`, /NOT_FOUND/);
await fails(CHITRA, `public.send_ride_message('${a1.booking_id}', 'Hi')`, /NOT_FOUND/);
assert.equal((await as(DRIVER, 'SELECT body FROM public.ride_messages')).length, 1);
assert.equal((await as(CHITRA, 'SELECT body FROM public.ride_messages')).length, 0);
assert.equal((await mine(DRIVER, 'driver')).find((x) => x.id === a1.booking_id).unread, 1);
await call(DRIVER, `public.mark_ride_messages_read('${a1.booking_id}')`);
assert.equal((await mine(DRIVER, 'driver')).find((x) => x.id === a1.booking_id).unread, 0);
for (let i = 0; i < 14; i += 1) await call(ANITA, `public.send_ride_message('${a1.booking_id}', 'm${i}')`);
await fails(ANITA, `public.send_ride_message('${a1.booking_id}', 'spam')`, /RATE_LIMITED/);
ok('only the two people on a booking can read or send its messages, with a rate limit');

// --- Start code
await fails(ANITA, `public.issue_ride_start_code('${a1.booking_id}')`, /INVALID_STATUS/);
await fails(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'DRIVER_ARRIVED')`, /INVALID_STATUS/);
await root(`UPDATE public.rides SET departure_at = now() + interval '20 minutes', estimated_arrival_at = now() + interval '5 hours' WHERE id = $1`, [ride]);
await fails(DRIVER, `public.issue_ride_start_code('${a1.booking_id}')`, /FORBIDDEN/);
let { code } = await call(ANITA, `public.issue_ride_start_code('${a1.booking_id}')`);
assert.match(code, /^\d{6}$/);
await fails(DRIVER, `public.verify_ride_start_code('${a1.booking_id}', '${code}')`, /INVALID_STATUS/);
await call(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'DRIVER_ARRIVED')`);
await fails(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'NO_SHOW')`, /INVALID_STATUS/);
await fails(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'COMPLETED')`, /INVALID_STATUS/);
await fails(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'IN_PROGRESS')`, /INVALID_STATUS/);
const wrong = code === '000000' ? '111111' : '000000';
for (let i = 0; i < 5; i += 1) assert.equal((await call(DRIVER, `public.verify_ride_start_code('${a1.booking_id}', '${wrong}')`)).verified, false);
assert.equal((await call(DRIVER, `public.verify_ride_start_code('${a1.booking_id}', '${code}')`)).verified, false);
({ code } = await call(ANITA, `public.issue_ride_start_code('${a1.booking_id}')`));
await fails(ANITA, `public.verify_ride_start_code('${a1.booking_id}', '${code}')`, /FORBIDDEN/);
assert.equal((await call(DRIVER, `public.verify_ride_start_code('${a1.booking_id}', '${code}')`)).verified, true);
await fails(DRIVER, `public.verify_ride_start_code('${a1.booking_id}', '${code}')`, /INVALID_STATUS/);
assert.equal((await root('SELECT count(*)::int c FROM public.ride_start_codes WHERE booking_id = $1', [a1.booking_id]))[0].c, 0);
ok('a ride starts only with the passenger\'s code; five wrong tries lock it and a used code cannot be replayed');

// --- Live location
await fails(DRIVER, `public.update_ride_location('${ride}', 16.6, 80.5, 10)`, /FEATURE_DISABLED/);
await call(ADMIN, `public.set_ride_feature_flag('live_location_enabled', true, 'Approved for pilot testing')`);
await call(DRIVER, `public.update_ride_location('${ride}', 16.6, 80.5, 10)`);
await fails(ANITA, `public.update_ride_location('${ride}', 1, 1, 10)`, /NOT_FOUND/);
assert.equal((await as(ANITA, 'SELECT lat FROM public.ride_live_locations')).length, 1);
assert.equal((await as(BALA, 'SELECT lat FROM public.ride_live_locations')).length, 0);
assert.equal((await as(OUTSIDER, 'SELECT lat FROM public.ride_live_locations')).length, 0);
// Nobody else, by any other way: not without an account, not by writing into the tables, not for someone else's booking.
for (const t of ['ride_messages', 'ride_live_locations']) {
  await db.exec('SET ROLE anon');
  await assert.rejects(() => db.query(`SELECT * FROM public.${t}`), /permission denied/);
  await db.exec('RESET ROLE');
  for (const who of [OUTSIDER, CHITRA, ANITA, DRIVER]) await assert.rejects(() => as(who, `DELETE FROM public.${t} WHERE true`), /permission denied/);
}
await assert.rejects(() => as(DRIVER, "UPDATE public.ride_messages SET body = 'changed' WHERE true"), /permission denied/);
await assert.rejects(() => as(OUTSIDER, `UPDATE public.ride_live_locations SET lat = 1 WHERE ride_id = '${ride}'`), /permission denied/);
for (const who of [OUTSIDER, CHITRA]) {
  await fails(who, `public.update_ride_location('${ride}', 1, 1, 10)`, /NOT_FOUND/);
  await call(who, `public.stop_ride_location('${ride}')`); // answers nothing, and must not end the driver's sharing
  assert.equal((await as(ANITA, 'SELECT lat FROM public.ride_live_locations')).length, 1);
  const unread = (await root('SELECT count(*)::int c FROM public.ride_messages WHERE read_at IS NULL'))[0].c;
  await call(who, `public.mark_ride_messages_read('${a1.booking_id}')`).catch((e) => assert.match(e.message, /NOT_FOUND/));
  assert.equal((await root('SELECT count(*)::int c FROM public.ride_messages WHERE read_at IS NULL'))[0].c, unread);
}
ok('chat and position cannot be read without an account, changed directly, or touched through somebody else\'s booking');

// --- Completion and reviews
await fails(ANITA, `public.submit_ride_review('${a1.booking_id}', 5)`, /INVALID_STATUS/);
await call(DRIVER, `public.advance_ride_booking('${a1.booking_id}', 'COMPLETED')`);
assert.equal((await as(ANITA, 'SELECT lat FROM public.ride_live_locations')).length, 0);
ok('location is visible only to confirmed passengers and only until they are dropped');
assert.equal((await root('SELECT status FROM public.rides WHERE id = $1', [ride]))[0].status, 'IN_PROGRESS');
await call(DRIVER, `public.advance_ride_booking('${c1.booking_id}', 'DRIVER_ARRIVED')`);
await call(CHITRA, `public.cancel_ride_booking('${c1.booking_id}', 'Plans changed')`);
await call(ANITA, `public.submit_ride_review('${a1.booking_id}', 5, 'Safe driver')`);
await fails(ANITA, `public.submit_ride_review('${a1.booking_id}', 1)`, /ALREADY_REVIEWED/);
await fails(OUTSIDER, `public.submit_ride_review('${a1.booking_id}', 1)`, /NOT_FOUND/);
assert.equal((await mine(ANITA))[0].other.rating, null);
await call(DRIVER, `public.submit_ride_review('${a1.booking_id}', 4)`);
assert.equal(Number((await mine(ANITA))[0].other.rating), 5);
ok('one review per person per completed ride, shown only after both sides review or 7 days pass');

// --- Safety
const rep = await call(ANITA, `public.submit_ride_report('unsafe_driving', 'Drove too fast', '${a1.booking_id}', true)`);
assert.match(rep.report_reference, /^RS-/);
await fails(OUTSIDER, `public.submit_ride_report('other', 'Not my ride', '${a1.booking_id}')`, /NOT_FOUND/);
const next = await draft({ hours: 30, instant: true });
await call(DRIVER, `public.publish_ride('${next}')`);
const at30 = (u) => as(u, `SELECT public.get_matching_rides($1, $2, $3, $4, now() + interval '30 hours') AS r`, [...P.vja, ...P.hyd]);
assert.equal((await at30(ANITA)).length, 0);
assert.equal((await at30(BALA)).length, 1);
await assert.rejects(() => book(ANITA, next, P.vja, P.hyd, 1, key(8)), /RIDE_UNAVAILABLE/);
await fails(ANITA, `public.get_ride_details('${next}')`, /NOT_FOUND/);
await fails(ANITA, 'public.get_ride_admin_reports()', /FORBIDDEN_ROLE/);
const [report] = (await as(ADMIN, 'SELECT public.get_ride_admin_reports() AS r')).map((x) => x.r);
assert.equal(report.reported, 'Dev Kumar');
await fails(ADMIN, `public.update_ride_report('${report.id}', 'RESOLVED', '')`, /VALIDATION_ERROR/);
await call(ADMIN, `public.update_ride_report('${report.id}', 'RESOLVED', 'Spoke to driver')`);
ok('reports reach the review team only, and blocking hides rides both ways');

for (let i = 0; i < 3; i += 1) await as(ANITA, `INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ('${ANITA}', 'Contact', '987654321${i}')`);
await assert.rejects(() => as(ANITA, `INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ('${ANITA}', 'Contact', '9876543219')`), /LIMIT_REACHED/);
await assert.rejects(() => as(BALA, `INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ('${ANITA}', 'Contact', '9876543218')`), /row-level security/);
assert.equal((await as(BALA, 'SELECT * FROM public.ride_emergency_contacts')).length, 0);
ok('emergency contacts are private and limited to three');

// --- Instant booking, cancellation and clean-up
const inst = await book(BALA, next, P.vja, P.hyd, 2, key(9));
assert.equal(inst.status, 'CONFIRMED');
await fails(OUTSIDER, `public.cancel_ride_booking('${inst.booking_id}', 'not mine')`, /NOT_FOUND/);
await call(BALA, `public.cancel_ride_booking('${inst.booking_id}', 'Plans changed')`);
assert.equal((await root('SELECT reserved_seats FROM public.rides WHERE id = $1', [next]))[0].reserved_seats, 0);
const inst2 = await book(CHITRA, next, P.vja, P.hyd, 1, key(10));
await call(DRIVER, `public.cancel_ride('${next}', 'Vehicle problem')`);
assert.equal((await root('SELECT status FROM public.ride_bookings WHERE id = $1', [inst2.booking_id]))[0].status, 'CANCELLED_BY_DRIVER');
await fails(DRIVER, `public.cancel_ride('${next}', 'Vehicle problem')`, /INVALID_STATUS/);
await fails(DRIVER, 'public.expire_outdated_rides()', /permission denied/);
const old = await draft({ hours: 50 });
await call(DRIVER, `public.publish_ride('${old}')`);
const stale = await book(CHITRA, old, P.vja, P.hyd, 1, key(11));
await root(`UPDATE public.rides SET departure_at = now() - interval '4 hours' WHERE id = $1`, [old]);
await root('SELECT public.expire_outdated_rides()');
assert.equal((await root('SELECT status FROM public.ride_bookings WHERE id = $1', [stale.booking_id]))[0].status, 'EXPIRED');
// --- Repeating a ride
const src = await draft({ hours: 200 });
await fails(DRIVER, `public.repeat_ride('${src}', ARRAY[now() + interval '224 hours'])`, /INVALID_STATUS/);
await call(DRIVER, `public.publish_ride('${src}')`);
const total = async () => (await root('SELECT count(*)::int c FROM public.rides'))[0].c;
const before = await total();
await fails(DRIVER, `public.repeat_ride('${src}', ARRAY[now() + interval '224 hours', now() + interval '225 hours'])`, /TIME_CONFLICT/);
assert.equal(await total(), before);
await fails(ANITA, `public.repeat_ride('${src}', ARRAY[now() + interval '224 hours'])`, /NOT_FOUND/);
assert.equal((await call(DRIVER, `public.repeat_ride('${src}', ARRAY[now() + interval '224 hours', now() + interval '248 hours'])`)).created, 2);
ok('repeating a ride publishes every date or none, and only for its own driver');

// --- Series, changing the time, matching requests
const series = await root('SELECT id FROM public.rides WHERE series_id = $1 ORDER BY departure_at', [src]);
assert.equal(series.length, 3);
await call(DRIVER, `public.update_ride('${src}', now() + interval '201 hours')`);
await fails(DRIVER, `public.update_ride('${src}', now() + interval '224 hours')`, /TIME_CONFLICT/);
await fails(DRIVER, `public.update_ride('${src}', now() + interval '61 days')`, /within 60 days/);
await fails(DRIVER, `public.update_ride('${src}', now() - interval '1 hour')`, /must be in the future/);
const wish = (who, a, b, hours, seats = 1) => call(who, `public.create_passenger_ride_request('My house', '12 Private Street', $1, $2, 'Office', 'Secret Road', $3, $4, now() + make_interval(hours => $5), $6)`, [...a, ...b, hours, seats]);
const { request_id: want } = await wish(CHITRA, P.sur, P.nal, 201);
await wish(BALA, P.nal, P.sur, 201); // the other way
await wish(ANITA, P.sur, P.nal, 210); // too late
await wish(OUTSIDER, P.sur, P.nal, 201, 5); // too many seats
const near = (who, ride = src) => as(who, `SELECT public.get_requests_for_ride('${ride}') AS r`);
const seenByDriver = (await near(DRIVER)).map((x) => x.r);
assert.deepEqual(seenByDriver.map((x) => [x.request_id, x.passenger.name, x.invited]), [[want, 'Chitra', false]]);
assert.ok(!/Private|Secret|house|Office|17\.1|79\.6/.test(JSON.stringify(seenByDriver)), 'no place, address or position');
assert.equal((await near(ANITA)).length, 0);
await fails(ANITA, `public.invite_ride_request('${src}', '${want}')`, /NOT_FOUND/);
for (let i = 0; i < 2; i++) await call(DRIVER, `public.invite_ride_request('${src}', '${want}')`);
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_notifications WHERE event_type = 'REQUEST_INVITE' AND user_id = $1`, [CHITRA]))[0].c, 1);
assert.equal((await as(CHITRA, 'SELECT public.get_my_ride_invites() AS r'))[0].r.ride_id, src);
assert.equal((await as(BALA, 'SELECT public.get_my_ride_invites() AS r')).length, 0);
await assert.rejects(() => as(DRIVER, 'SELECT * FROM public.ride_request_invites'), /permission denied/);
await book(CHITRA, src, P.vja, P.hyd, 1, key(20));
await fails(DRIVER, `public.update_ride('${src}', now() + interval '202 hours')`, /asked for a seat/);
await fails(ANITA, `public.cancel_ride_series('${src}', 'Not mine')`, /NOT_FOUND/);
assert.equal((await call(DRIVER, `public.cancel_ride_series('${series[2].id}', 'Vehicle sold')`)).cancelled, 3);
assert.equal((await root(`SELECT status FROM public.ride_bookings WHERE ride_id = $1`, [src]))[0].status, 'CANCELLED_BY_DRIVER');
ok('drivers see matching requests without places, invite once, move an unbooked ride, and cancel a whole series');

const savePlace = (who, owner, label) => as(who, `INSERT INTO public.ride_saved_places (user_id, label, name, address, state, lat, lon) VALUES ($1, $2, 'KL University', 'Vaddeswaram', 'Andhra Pradesh', 16.44, 80.62)`, [owner, label]);
for (let i = 0; i < 5; i++) await savePlace(ANITA, ANITA, `Place ${i}`);
await assert.rejects(() => savePlace(ANITA, ANITA, 'Sixth'), /up to 5/);
await assert.rejects(() => savePlace(BALA, ANITA, 'Not mine'), /row-level security/);
assert.equal((await as(BALA, 'SELECT * FROM public.ride_saved_places')).length, 0);
const [shown] = (await as(ADMIN, 'SELECT public.get_ride_admin_reviews() AS r')).map((x) => x.r);
await assert.rejects(() => as(ANITA, 'SELECT public.get_ride_admin_reviews()'), /FORBIDDEN_ROLE/);
await fails(ADMIN, `public.set_ride_review_hidden('${shown.id}', true, '')`, /VALIDATION_ERROR/);
await call(ADMIN, `public.set_ride_review_hidden('${shown.id}', true, 'Abusive language')`);
assert.equal((await root('SELECT is_hidden h FROM public.ride_reviews WHERE id = $1', [shown.id]))[0].h, true);
await call(ADMIN, `public.set_ride_review_hidden('${shown.id}', false, 'Restored after a check')`);
await db.exec('SET ROLE anon');
assert.equal((await db.query('SELECT public_rides_enabled p FROM public.ride_feature_flags')).rows[0].p, true);
await assert.rejects(() => db.query('SELECT updated_by FROM public.ride_feature_flags'), /permission denied/);
await assert.rejects(() => db.query('UPDATE public.ride_feature_flags SET public_rides_enabled = true'), /permission denied/);
await db.exec('RESET ROLE');
ok('saved places are private and limited; reviewers can hide and restore a review with a reason');

// --- Approval withdrawn after publishing
const last = await draft({ hours: 70, instant: true });
await call(DRIVER, `public.publish_ride('${last}')`);
const at70 = () => as(CHITRA, `SELECT public.get_matching_rides($1, $2, $3, $4, now() + interval '70 hours') AS r`, [...P.vja, ...P.hyd]);
assert.equal((await at70()).length, 1);
const kept = await book(BALA, last, P.vja, P.hyd, 1, key(12));
await root(`UPDATE public.ride_documents SET status = 'rejected' WHERE doc_category = 'insurance' AND vehicle_id = $1`, [car]);
assert.equal((await at70()).length, 0);
await assert.rejects(() => book(CHITRA, last, P.vja, P.hyd, 1, key(13)), /RIDE_UNAVAILABLE/);
await call(ADMIN, `public.suspend_ride_member('${DRIVER}', 'Unsafe driving confirmed')`);
assert.equal((await root('SELECT status FROM public.rides WHERE id = $1', [last]))[0].status, 'CANCELLED');
assert.equal((await root('SELECT status FROM public.ride_bookings WHERE id = $1', [kept.booking_id]))[0].status, 'CANCELLED_BY_DRIVER');
ok('withdrawn insurance hides a ride at once, and suspending a driver cancels their rides and tells passengers');

const overview = await call(ADMIN, 'public.get_ride_admin_overview()');
assert.equal(overview.metrics.members, 5);
assert.ok((await root('SELECT count(*)::int c FROM public.ride_admin_audit'))[0].c >= 9);
ok('instant booking, cancellation, expiry and the admin audit trail');

// --- Dashboards
{
const rows = async (who, sql, params) => (await as(who, `SELECT ${sql} AS r`, params)).map((x) => x.r);
await root(`UPDATE public.ride_documents SET status = 'approved' WHERE doc_category = 'insurance' AND vehicle_id = $1`, [car]);
await root(`UPDATE public.ride_members SET membership_status = 'active' WHERE user_id = $1`, [DRIVER]);
const src2 = await draft({ hours: 300 });
await call(DRIVER, `public.publish_ride('${src2}')`);
const wishFor = (who, vehicle, walk, luggage, notes = null) => call(who, `public.create_passenger_ride_request('My house', '12 Private Street', $1, $2, 'Office', 'Secret Road', $3, $4,
  now() + interval '300 hours', 1, 30, 'PUBLIC', $5, $6, $7, $8)`, [...P.sur, ...P.nal, vehicle, walk, luggage, notes]);
const { request_id: fits } = await wishFor(CHITRA, 'car', 2000, 'medium', 'Two small bags');
const { request_id: noBike } = await wishFor(ANITA, 'motorcycle', 2000, 'none');
const { request_id: bigBag } = await wishFor(BALA, null, 2000, 'large');
assert.deepEqual((await root('SELECT preferred_vehicle_category v, max_walking_meters w, luggage_allowance l, notes n FROM public.ride_passenger_requests WHERE id = $1', [fits]))[0], { v: 'car', w: 2000, l: 'medium', n: 'Two small bags' });
await assert.rejects(() => wishFor(CHITRA, 'truck', 500, 'none'), /VALIDATION_ERROR/);
await assert.rejects(() => wishFor(CHITRA, null, 500, 'none', 'x'.repeat(301)), /VALIDATION_ERROR/);
const matching = (await near(DRIVER, src2)).map((x) => x.r);
assert.deepEqual(matching.map((x) => [x.request_id, x.luggage, x.notes, x.declined]), [[fits, 'medium', 'Two small bags', false]]);
assert.ok(noBike && bigBag);
await call(DRIVER, `public.invite_ride_request('${src2}', '${fits}')`);
const [inv] = await rows(CHITRA, 'public.get_my_ride_invites()');
assert.deepEqual([inv.ride_id, inv.pickup_name, inv.remaining_seats, inv.vehicle], [src2, 'Benz Circle', 2, 'White Maruti Dzire']);
assert.equal((await call(CHITRA, 'public.get_my_ride_counts()')).invites, 1);
await fails(BALA, `public.decline_ride_invite('${fits}', '${src2}')`, /NOT_FOUND/);
await call(CHITRA, `public.decline_ride_invite('${fits}', '${src2}')`);
await fails(CHITRA, `public.decline_ride_invite('${fits}', '${src2}')`, /NOT_FOUND/);
assert.equal((await rows(CHITRA, 'public.get_my_ride_invites()')).length, 0);
assert.deepEqual((await near(DRIVER, src2)).map((x) => [x.r.invited, x.r.declined]), [[true, true]]);
await call(DRIVER, `public.invite_ride_request('${src2}', '${fits}')`);
assert.equal((await rows(CHITRA, 'public.get_my_ride_invites()')).length, 0, 'a declined invitation is not sent again');
for (let i = 0; i < 9; i++) await wishFor(OUTSIDER, null, 500, 'none').catch((e) => { throw new Error(`request ${i}: ${e.message}`); });
await assert.rejects(() => wishFor(OUTSIDER, null, 500, 'none'), /LIMIT_REACHED/);
ok('a request keeps its choices, reaches only drivers who fit, and an invitation can be declined once');

const notices = (u) => root('SELECT title t, body b FROM public.ride_notifications WHERE user_id = $1 ORDER BY created_at DESC, id', [u]);
assert.ok((await notices(DRIVER)).some((n) => n.t === 'You are a verified member') && (await notices(DRIVER)).some((n) => n.b === 'Your Maruti Dzire is approved.'));
const [{ id: photo }] = await root(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size) VALUES ($1, 'identity_age', 'again', 'i.pdf', 'application/pdf', 10) RETURNING id`, [BALA]);
await call(ADMIN, `public.review_ride_document('${photo}', 'rejected', 'The photo is blurred')`);
assert.ok((await notices(BALA)).some((n) => n.t === 'Changes needed: identity proof' && n.b === 'Your identity proof was not approved. Reason: The photo is blurred'));
await root(`UPDATE public.ride_members SET membership_status = 'rejected', identity_verification_status = 'rejected' WHERE user_id = $1`, [OUTSIDER]);
await root(`UPDATE public.ride_vehicles SET verification_status = 'rejected', rejection_reason = 'Plate not readable' WHERE id = $1`, [bike]);
const send = (owner, cat, vehicle = null) => root(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, vehicle_id) VALUES ($1, $2, gen_random_uuid()::text, 'i.pdf', 'application/pdf', 10, $3)`, [owner, cat, vehicle]);
await send(OUTSIDER, 'identity_age');
await send(DRIVER, 'vehicle_photo', bike);
assert.deepEqual((await root('SELECT membership_status m, identity_verification_status i FROM public.ride_members WHERE user_id = $1', [OUTSIDER]))[0], { m: 'pending', i: 'pending' });
assert.equal((await root('SELECT verification_status v FROM public.ride_vehicles WHERE id = $1', [bike]))[0].v, 'pending');
await root(`UPDATE public.ride_members SET membership_status = 'suspended' WHERE user_id = $1`, [OUTSIDER]);
await send(OUTSIDER, 'identity_age');
assert.equal((await root('SELECT membership_status m FROM public.ride_members WHERE user_id = $1', [OUTSIDER]))[0].m, 'suspended', 'a suspended member cannot get back in with an upload');
await root(`UPDATE public.ride_members SET membership_status = 'active', identity_verification_status = 'approved' WHERE user_id = $1`, [OUTSIDER]);
await root(`DELETE FROM public.ride_documents WHERE status = 'pending' OR id = $1`, [photo]);
await root(`UPDATE public.ride_vehicles SET verification_status = 'approved' WHERE id = $1`, [bike]);
ok('a corrected document sends a refused member or vehicle back to review, never a suspended one');
ok('members are told when a reviewer approves or refuses something, with the reason');

const chats = await rows(BALA, 'public.get_my_ride_conversations()');
const talked = (await root('SELECT DISTINCT booking_id b FROM public.ride_messages'))[0].b;
const [{ passenger_id: talker }] = await root('SELECT passenger_id FROM public.ride_bookings WHERE id = $1', [talked]);
const mine = (await rows(talker, 'public.get_my_ride_conversations()')).find((c) => c.booking_id === talked);
assert.ok(mine.last_body && mine.other.name === 'Dev' && !JSON.stringify(mine).includes(DRIVER));
const nobody = [ANITA, BALA, CHITRA, OUTSIDER].find((u) => u !== talker);
assert.ok(!(await rows(nobody, 'public.get_my_ride_conversations()')).some((c) => c.booking_id === talked) && Array.isArray(chats));
const steps = await rows(talker, 'public.get_ride_booking_timeline($1)', [talked]);
assert.ok(steps.length >= 2 && steps.every((s) => ['you', 'driver', 'passenger', 'yatrasetu'].includes(s.by)) && !JSON.stringify(steps).includes(DRIVER));
assert.equal((await rows(nobody, 'public.get_ride_booking_timeline($1)', [talked])).length, 0);
ok('conversations and the booking history are visible only to the two people in the booking');

const [{ blocker_id: who, blocked_id: whom } = {}] = await root('SELECT blocker_id, blocked_id FROM public.ride_blocks');
if (!who) await root('INSERT INTO public.ride_blocks VALUES ($1, $2)', [ANITA, OUTSIDER]);
const [a, z] = who ? [who, whom] : [ANITA, OUTSIDER];
assert.ok((await rows(a, 'public.get_my_ride_blocks()')).some((b) => b.user_id === z));
assert.equal((await rows(z, 'public.get_my_ride_blocks()')).some((b) => b.user_id === a), false);
await fails(z, `public.unblock_ride_member('${z}')`, /NOT_FOUND/);
await call(a, `public.unblock_ride_member('${z}')`);
assert.equal((await rows(a, 'public.get_my_ride_blocks()')).some((b) => b.user_id === z), false);
const place = (name) => ({ name, address: name, lat: 16.44, lon: 80.62 });
const saveRoute = (as_, owner, to = place('B')) => as(as_, 'INSERT INTO public.ride_saved_routes (user_id, label, from_place, to_place) VALUES ($1, $2, $3, $4)', [owner, 'Work', place('A'), to]);
for (let i = 0; i < 5; i++) await saveRoute(ANITA, ANITA);
await assert.rejects(() => saveRoute(ANITA, ANITA), /up to 5/);
await assert.rejects(() => saveRoute(BALA, ANITA), /row-level security/);
await assert.rejects(() => saveRoute(BALA, BALA, { ...place('B'), lat: 60 }), /check constraint/);
assert.equal((await as(BALA, 'SELECT * FROM public.ride_saved_routes')).length, 0);
ok('blocks can be seen and undone only by the person who set them; saved routes are private and limited');

assert.equal((await rows(CHITRA, 'public.get_popular_ride_routes()')).length, 0, 'one driver never makes a popular route');
const day2 = await draft({ hours: 30 });
await call(DRIVER, `public.publish_ride('${day2}')`);
const [close] = await rows(CHITRA, 'public.get_nearby_rides($1, $2)', P.vja);
assert.deepEqual([close.ride_id, close.driver.name, close.pickup_walk_meters], [day2, 'Dev', 0]);
assert.ok(!('registration' in close) && !('driver_id' in close));
assert.equal((await rows(CHITRA, 'public.get_nearby_rides($1, $2)', P.hyd)).length, 0);
assert.equal((await rows(DRIVER, 'public.get_nearby_rides($1, $2)', P.vja)).length, 0, 'not my own rides');
await root('UPDATE public.ride_feature_flags SET public_rides_enabled = false');
assert.equal((await rows(CHITRA, 'public.get_nearby_rides($1, $2)', P.vja)).length, 0);
await root(`INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, seats_offered, status)
  SELECT u, vehicle_id, 'Hub', 'x', 16.5, 80.6, 'Campus', 'y', 16.44, 80.62, now() - interval '3 days', 1, 'COMPLETED' FROM public.rides, unnest($1::uuid[]) u WHERE id = $2`, [[ANITA, BALA, CHITRA], day2]);
assert.equal((await rows(CHITRA, 'public.get_popular_ride_routes()')).length, 0, 'nothing is shown while rides are off');
await root('UPDATE public.ride_feature_flags SET public_rides_enabled = true');
await db.exec('SET ROLE anon');
const popular = (await db.query('SELECT public.get_popular_ride_routes() AS r')).rows.map((x) => x.r);
await assert.rejects(() => db.query('SELECT public.get_nearby_rides(16.5, 80.6)'), /permission denied/);
await db.exec('RESET ROLE');
assert.deepEqual(popular.map((r) => [r.pickup_name, r.destination_name, r.rides]), [['Hub', 'Campus', 3]]);
ok('nearby rides follow the search rules; popular routes need three drivers and stay empty while rides are off');

for (const f of ["public.get_ride_admin_list('members')", `public.get_ride_admin_member('${ANITA}')`, 'public.get_ride_admin_metrics(current_date, current_date)']) await assert.rejects(() => rows(ANITA, f), /FORBIDDEN_ROLE/);
const list = (kind, ...rest) => rows(ADMIN, 'public.get_ride_admin_list($1, $2, $3, $4, $5)', [kind, ...rest, ...Array(4 - rest.length).fill(null)]);
for (const kind of ['members', 'drivers', 'vehicles', 'documents', 'rides', 'bookings', 'requests', 'audit']) assert.ok((await list(kind)).length > 0, kind);
await assert.rejects(() => list('secrets'), /VALIDATION_ERROR/);
assert.deepEqual((await list('members', null, 'anita')).map((m) => m.name), ['Anita Rao']);
assert.deepEqual((await list('members', null, '%')).length, 0, 'a percent sign is searched as text');
assert.deepEqual((await list('drivers')).map((m) => [m.name, m.driver_ready]), [['Dev Kumar', true]]);
assert.deepEqual((await list('vehicles', null, 'ap39 cd')).map((v) => v.owner), ['Dev Kumar']);
assert.equal((await list('bookings', null, null, '2020-01-01', '2020-12-31')).length, 0);
assert.ok((await list('documents', 'rejected')).every((d) => d.status === 'rejected' && d.owner && !('file_path' in d)));
const file = await call(ADMIN, `public.get_ride_admin_member('${DRIVER}')`);
assert.ok(file.documents.length >= 3 && file.vehicles.some((v) => v.ready) && file.history.length && !JSON.stringify(file).includes('file_path'));
const today = (await root(`SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text d`))[0].d;
const m = await call(ADMIN, 'public.get_ride_admin_metrics($1, $1)', [today]);
const confirmed = await db.query(`SELECT count(DISTINCT booking_id)::int AS n FROM ride_booking_events WHERE new_status = 'CONFIRMED'`);
assert.equal(m.period.accepted, confirmed.rows[0].n, 'a request cancelled before the answer is not an accepted seat');
assert.equal(m.period.new_members, 5);
assert.equal(m.period.bookings, (await root('SELECT count(*)::int c FROM public.ride_bookings'))[0].c);
await fails(ADMIN, `public.get_ride_admin_metrics('2020-01-01', '2026-01-01')`, /one year/);
ok('reviewers can list, search, filter by date and open one member; nobody else can');
}

await db.close();
console.log('ALL RIDEMATE BOOKING TESTS PASSED');
