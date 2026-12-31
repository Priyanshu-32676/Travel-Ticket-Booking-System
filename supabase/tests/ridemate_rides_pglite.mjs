// Editing rides, offers from drivers, disputes, trip links, notices and communities.
// Every call runs as the real `authenticated` or `anon` role, so missing grants fail here.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, CHITRA, OUTSIDER, ADMIN, DRIVER2] = [1, 2, 3, 4, 5, 6, 7].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, sql, params) {
  await db.exec(user ? `SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;` : `SET request.jwt.claim.sub = ''; SET ROLE anon;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('RESET ROLE;'); }
}
const call = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params))[0]?.r;
const rows = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params)).map((x) => x.r);
const fails = (user, expr, re, params) => assert.rejects(() => call(user, expr, params), re);
const ok = (m) => console.log(`PASS: ${m}`);
const one = async (sql, params) => (await root(sql, params))[0];
let n = 0;
const key = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

const people = { [DRIVER]: 'Dev Kumar', [ANITA]: 'Anita Rao', [BALA]: 'Bala S', [CHITRA]: 'Chitra N', [OUTSIDER]: 'Omar Z', [ADMIN]: 'Admin One', [DRIVER2]: 'Esha P' };
for (const [i, [u, name]] of Object.entries(people).entries()) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root('INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone', [u, name, `999999999${i}`]);
  await root(`INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, phone_verified_at, terms_accepted_at, terms_version, privacy_consent_at)
    VALUES ($1, $2, 'active', 'approved', now(), now(), now(), 'v1', now())`, [u, name]);
  await db.exec(memberPapers(u));
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);
await root(`UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true, public_rides_enabled = true, bookings_enabled = true, chat_enabled = true`);
await root(`INSERT INTO public.ride_regions (state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled, compliance_note, updated_by) VALUES ('andhra pradesh', true, true, true, true, 'test', '${ADMIN}'), ('telangana', true, true, true, true, 'test', '${ADMIN}')
  ON CONFLICT (state) DO UPDATE SET is_enabled = true, motorcycle_enabled = true, scooter_enabled = true, car_enabled = true`);
const cars = {};
for (const [u, no] of [[DRIVER, 'AP39CD5678'], [DRIVER2, 'AP39CD9999']]) {
  cars[u] = (await one(`INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status)
    VALUES ($1, 'sedan', 'Maruti', 'Dzire', $2, 'White', 'Petrol', 5, 'approved') RETURNING id`, [u, no])).id;
  await db.exec(licence(u)); await db.exec(vehiclePapers(u, cars[u]));
}
const P = { vja: [16.5062, 80.648], sur: [17.14, 79.62], nal: [17.2, 79.2], hyd: [17.385, 78.4867] };
const line = [P.vja, [16.85, 80.1], P.sur, P.nal, P.hyd];
await cacheRoute(db, line);
await cacheRoute(db, line, { waypoints: [P.vja, P.sur, P.hyd] });
const OPTIONS = { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', luggage_allowance: 'medium' };
const T0 = Date.now();
const time = (hours) => new Date(T0 + hours * 3600e3).toISOString();
async function ride(hours, { driver = DRIVER, seats = 2, instant = false, publish = true, community = null, stops = [] } = {}) {
  const r = await call(driver, `public.create_ride($1, 'Benz Circle', 'Benz Circle, Vijayawada', $2, $3, 'Ameerpet', 'Ameerpet, Hyderabad', $4, $5, $6, 1, $7, 1000, $8, true, $9)`,
    [cars[driver], ...P.vja, ...P.hyd, time(hours), seats, community ? 'COLLEGE_ONLY' : 'PUBLIC', community]);
  await call(driver, 'public.configure_ride($1, NULL, $2)', [r.ride_id, { ...OPTIONS, instant_booking: instant, stops }]);
  if (publish) await call(driver, 'public.publish_ride($1)', [r.ride_id]);
  return r.ride_id;
}
const book = (u, r, a, b, seats = 1, k = key()) => call(u, `public.request_ride_booking($1, $2, 'Pickup', $3, $4, 'Drop', $5, $6, NULL, $7)`, [r, seats, ...a, ...b, k]);
const accept = (d, b) => call(d, 'public.respond_ride_booking($1, true)', [b.booking_id]);
const status = async (t, x) => (await one(`SELECT status FROM public.${t} WHERE id = $1`, [x])).status;
const notices = (u, type) => root('SELECT title, body, link FROM public.ride_notifications WHERE user_id = $1 AND event_type = $2 ORDER BY created_at DESC', [u, type]);

// --- Drafts, editing, copying
const SUR = { name: 'Suryapet', address: 'Suryapet, Telangana', lat: P.sur[0], lon: P.sur[1] };
const draft = await ride(20, { publish: false, stops: [SUR] });
const saved = await call(DRIVER, 'public.get_ride_for_edit($1)', [draft]);
assert.deepEqual([saved.status, saved.pickup.state, saved.stops.map((s) => s.name), saved.seats, saved.luggage, saved.has_passengers], ['DRAFT', 'andhra pradesh', ['Suryapet'], 2, 'medium', false]);
await fails(ANITA, 'public.get_ride_for_edit($1)', /NOT_FOUND/, [draft]);
assert.equal((await call(DRIVER, `public.cancel_ride($1, 'Draft deleted')`, [draft])).status, 'DELETED');
assert.equal((await one('SELECT count(*)::int c FROM public.rides')).c, 0);
const r1 = await ride(24);
await fails(ANITA, 'public.reopen_ride($1)', /NOT_FOUND/, [r1]);
assert.equal((await call(DRIVER, 'public.reopen_ride($1)', [r1])).status, 'DRAFT');
const base = { pickup: { name: 'Benz Circle', address: 'Vijayawada', lat: P.vja[0], lon: P.vja[1] }, destination: { name: 'Hitech City', address: 'Hyderabad', lat: P.hyd[0], lon: P.hyd[1] }, vehicle_id: cars[DRIVER], occupants: 2, seats: 3, max_detour: 1000, helmet: false, departure_at: time(24) };
await fails(DRIVER, 'public.change_ride_draft($1, $2)', /exceed available/, [r1, { ...base, seats: 4 }]);
await fails(DRIVER, 'public.change_ride_draft($1, $2)', /FORBIDDEN_VEHICLE/, [r1, { ...base, vehicle_id: cars[DRIVER2] }]);
await call(DRIVER, 'public.change_ride_draft($1, $2)', [r1, base]);
await fails(DRIVER, 'public.publish_ride($1)', /ROUTE_REQUIRED/, [r1]); // the old route does not count for new places
await call(DRIVER, 'public.configure_ride($1, NULL, $2)', [r1, { ...OPTIONS, stops: [SUR] }]);
await call(DRIVER, 'public.publish_ride($1)', [r1]);
const shown = await call(ANITA, 'public.get_ride_details($1)', [r1]);
assert.equal(shown.destination_name, 'Hitech City');
assert.ok(shown.stop_times.length === 1 && new Date(shown.stop_times[0]) > new Date(shown.departure_at) && new Date(shown.stop_times[0]) < new Date(shown.estimated_arrival_at));
await fails(DRIVER, 'public.change_ride_draft($1, $2)', /Only a draft/, [r1, base]);
await call(DRIVER, `public.cancel_ride($1, 'Not going')`, [r1]);
assert.equal(await status('rides', r1), 'CANCELLED', 'a ride that was public stays in the history');
const r2 = await ride(24);
await call(DRIVER, 'public.update_ride($1, NULL, 3, 15, NULL, $2)', [r2, { luggage_allowance: 'large', ac_available: true, max_detour_meters: 2000 }]);
assert.deepEqual(await one('SELECT seats_offered s, waiting_time_minutes w, luggage_allowance l, ac_available a, max_detour_meters d FROM public.rides WHERE id = $1', [r2]), { s: 3, w: 15, l: 'large', a: true, d: 2000 });
ok('a draft can be opened, finished or removed; a public ride goes back to a draft while nobody has asked for a seat');

// --- Changing the time with passengers
const a1 = await book(ANITA, r2, P.vja, P.hyd);
await accept(DRIVER, a1);
const b1 = await book(BALA, r2, P.vja, P.sur);
await fails(DRIVER, 'public.reopen_ride($1)', /asked for a seat/, [r2]);
await fails(DRIVER, 'public.update_ride($1, $2)', /up to 30 minutes/, [r2, time(25)]);
for (const o of [{ ac_available: false }, { luggage_allowance: 'none' }, { pets_allowed: true }]) await fails(DRIVER, 'public.update_ride($1, NULL, NULL, NULL, NULL, $2)', /promised/, [r2, o]);
await fails(DRIVER, 'public.update_ride($1, NULL, NULL, 5)', /promised/, [r2]);
const other = await ride(29.2, { driver: DRIVER2, instant: true });
await book(ANITA, other, P.vja, P.hyd);
await root(`UPDATE public.rides SET departure_at = $2, estimated_arrival_at = $2::timestamptz + interval '4 hours 30 minutes' WHERE id = $1`, [other, time(28.8)]);
await fails(DRIVER, 'public.update_ride($1, $2)', /TIME_CONFLICT: A passenger/, [r2, time(24.4)]);
await call(ANITA, `public.cancel_ride_booking($1, 'Not needed')`, [(await one('SELECT id FROM public.ride_bookings WHERE ride_id = $1', [other])).id]);
assert.equal((await call(DRIVER, 'public.update_ride($1, $2)', [r2, time(24.4)])).told, 2);
await call(DRIVER, 'public.update_ride($1, $2)', [r2, time(24.5)]);
await fails(DRIVER, 'public.update_ride($1, $2)', /up to 30 minutes/, [r2, time(24.9)]); // small steps do not add up
assert.equal((await notices(ANITA, 'RIDE_RESCHEDULED')).length, 2);
assert.equal((await notices(ANITA, 'RIDE_RESCHEDULED'))[0].link, `/customer/ridemate/bookings/${a1.booking_id}`);
assert.equal((await notices(BALA, 'RIDE_RESCHEDULED')).length, 2);
ok('with passengers the time moves at most 30 minutes in total, never into another ride of theirs, and each of them is told');

// --- Offers from drivers
const wish = (u, a, b, hours, { seats = 1, walk = 3000, community = null } = {}) => call(u, `public.create_passenger_ride_request('My house', '12 Private Street', $1, $2, 'Office', 'Secret Road', $3, $4, $5, $6, 60, $7, NULL, $8, 'small', 'Window seat', $9)`,
  [...a, ...b, time(hours), seats, community ? 'COLLEGE_ONLY' : 'PUBLIC', walk, community]).then((r) => r.request_id);
const r3 = await ride(50);
const want = await wish(CHITRA, P.sur, P.nal, 50);
assert.equal((await notices(DRIVER, 'REQUEST_NEARBY')).length, 1, 'a driver on this route hears about it');
assert.equal((await notices(DRIVER2, 'REQUEST_NEARBY')).length, 0);
const off = { name: 'Far away', lat: 15.0, lon: 78.0 };
await fails(DRIVER, 'public.invite_ride_request($1, $2, $3)', /ROUTE_MISMATCH/, [r3, want, { pickup: off }]);
await fails(DRIVER, 'public.invite_ride_request($1, $2, $3)', /ROUTE_MISMATCH/, [r3, want, { pickup: { name: 'After the drop', lat: P.hyd[0], lon: P.hyd[1] } }]);
await fails(DRIVER, 'public.invite_ride_request($1, $2, $3)', /too long/, [r3, want, { note: 'x'.repeat(201) }]);
await call(DRIVER, 'public.invite_ride_request($1, $2, $3)', [r3, want, { pickup: { name: 'Suryapet bus stand', lat: 17.145, lon: 79.61 }, note: 'I stop here anyway' }]);
let [offer] = await rows(CHITRA, 'public.get_my_ride_invites()');
assert.deepEqual([offer.suggested_pickup, offer.suggested_drop, offer.note], ['Suryapet bus stand', null, 'I stop here anyway']);
assert.ok(offer.pickup_walk_meters > 500 && offer.pickup_walk_meters < 2500 && offer.drop_walk_meters < 100);
assert.deepEqual((await rows(DRIVER, 'public.get_my_sent_ride_invites()')).map((x) => x.state), ['PENDING']);
assert.ok(!/Private|Secret|My house|Office/.test(JSON.stringify(await rows(DRIVER, 'public.get_my_sent_ride_invites()'))));
await fails(DRIVER2, 'public.withdraw_ride_invite($1, $2)', /NOT_FOUND/, [want, r3]);
await call(DRIVER, 'public.withdraw_ride_invite($1, $2)', [want, r3]);
assert.equal((await rows(CHITRA, 'public.get_my_ride_invites()')).length, 0);
await fails(CHITRA, 'public.accept_ride_invite($1, $2, $3)', /taken this offer back/, [want, r3, key()]);
assert.equal((await rows(DRIVER, 'public.get_requests_for_ride($1)', [r3]))[0].invited, false);
await call(DRIVER, 'public.invite_ride_request($1, $2)', [r3, want]);
[offer] = await rows(CHITRA, 'public.get_my_ride_invites()');
assert.deepEqual([offer.suggested_pickup, offer.note], [null, null]);
assert.equal((await notices(CHITRA, 'REQUEST_INVITE')).length, 1, 'sending again does not ring twice');
await fails(ANITA, 'public.accept_ride_invite($1, $2, $3)', /NOT_FOUND/, [want, r3, key()]);
const got = await call(CHITRA, 'public.accept_ride_invite($1, $2, $3)', [want, r3, key()]);
assert.equal(got.status, 'CONFIRMED');
assert.equal((await call(CHITRA, 'public.accept_ride_invite($1, $2, $3)', [want, r3, key()])).booking_id, got.booking_id, 'a second tap gives the same booking');
assert.equal(await status('ride_passenger_requests', want), 'MATCHED');
assert.equal((await rows(DRIVER, 'public.get_my_sent_ride_invites()'))[0].state, 'ACCEPTED');
assert.equal((await notices(DRIVER, 'INVITE_ACCEPTED'))[0].link, `/customer/ridemate/bookings/${got.booking_id}`);
await fails(DRIVER, 'public.withdraw_ride_invite($1, $2)', /already been answered/, [want, r3]);
await call(DRIVER, `public.cancel_ride_booking($1, 'My car is broken')`, [got.booking_id]);
assert.equal(await status('ride_passenger_requests', want), 'OPEN', 'the request is open again when the driver backs out');
ok('a driver suggests a place on the route, takes an offer back and offers again; accepting once confirms the seat and closes the request');

await root(`UPDATE public.ride_documents SET status = 'rejected' WHERE doc_category = 'insurance' AND vehicle_id = $1`, [cars[DRIVER2]]);
const r4 = (await one(`INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, seats_offered, status, luggage_allowance, route_distance_meters)
  VALUES ($1, $2, 'A', 'A', $3, $4, 'B', 'B', $5, $6, $7, $7::timestamptz + interval '4 hours', 2, 'PUBLISHED', 'large', 1000) RETURNING id`, [DRIVER2, cars[DRIVER2], ...P.vja, ...P.hyd, time(50)])).id;
await root('INSERT INTO public.ride_route_geometry (ride_id, route_line) SELECT $1, route_line FROM public.ride_route_geometry WHERE ride_id = $2', [r4, r3]);
await fails(DRIVER2, 'public.invite_ride_request($1, $2)', /DRIVER_NOT_READY/, [r4, want]);
assert.equal((await rows(DRIVER2, 'public.get_nearby_ride_requests($1, $2)', P.sur)).length, 0, 'a driver without papers sees no requests');
const [seen] = await rows(DRIVER, 'public.get_nearby_ride_requests($1, $2)', P.sur);
assert.deepEqual([seen.request_id, seen.seats, seen.heading, seen.distance_km], [want, 1, 'west', 1]);
assert.ok(!/Private|Secret|My house|Office|Chitra|17\.1|79\.6/.test(JSON.stringify(seen)));
assert.equal((await rows(ANITA, 'public.get_nearby_ride_requests($1, $2)', P.sur)).length, 0, 'only drivers');
await root(`UPDATE public.ride_documents SET status = 'approved' WHERE doc_category = 'insurance' AND vehicle_id = $1`, [cars[DRIVER2]]);
assert.equal((await rows(ANITA, 'public.get_nearby_rides($1, $2, 25000)', [16.65, 80.648])).length > (await rows(ANITA, 'public.get_nearby_rides($1, $2, 1000)', [16.65, 80.648])).length, true, 'the radius is used');
ok('only a driver with valid papers can offer a seat or see requests nearby, and those show no name, place or position');

// --- The journey itself: several passengers, on the way, papers, completion
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes', estimated_arrival_at = now() + interval '5 hours' WHERE id = $1`, [r2]);
await accept(DRIVER, b1);
await fails(ANITA, `public.advance_ride_booking($1, 'DRIVER_ARRIVING')`, /FORBIDDEN/, [a1.booking_id]);
await call(DRIVER, `public.advance_ride_booking($1, 'DRIVER_ARRIVING')`, [a1.booking_id]);
await fails(DRIVER, `public.advance_ride_booking($1, 'DRIVER_ARRIVING')`, /INVALID_STATUS/, [a1.booking_id]);
assert.equal(await status('ride_bookings', a1.booking_id), 'CONFIRMED');
assert.ok((await rows(ANITA, 'public.get_my_ride_bookings()')).find((b) => b.id === a1.booking_id).on_the_way_at);
assert.ok((await rows(ANITA, 'public.get_ride_booking_timeline($1)', [a1.booking_id])).some((e) => e.status === 'DRIVER_ARRIVING'));
for (const b of [a1, b1]) await call(DRIVER, `public.advance_ride_booking($1, 'DRIVER_ARRIVED')`, [b.booking_id]);
const { code } = await call(ANITA, 'public.issue_ride_start_code($1)', [a1.booking_id]);
await root(`UPDATE public.ride_documents SET expires_at = current_date - 2 WHERE doc_category = 'insurance' AND vehicle_id = $1`, [cars[DRIVER]]);
await fails(DRIVER, 'public.verify_ride_start_code($1, $2)', /DRIVER_NOT_READY/, [a1.booking_id, code]);
await root(`UPDATE public.ride_documents SET expires_at = current_date + 300 WHERE doc_category = 'insurance' AND vehicle_id = $1`, [cars[DRIVER]]);
assert.equal((await call(DRIVER, 'public.verify_ride_start_code($1, $2)', [a1.booking_id, code])).verified, true);
const { code: code2 } = await call(BALA, 'public.issue_ride_start_code($1)', [b1.booking_id]);
await call(DRIVER, 'public.verify_ride_start_code($1, $2)', [b1.booking_id, code2]);
await call(DRIVER, `public.advance_ride_booking($1, 'COMPLETED')`, [b1.booking_id]);
assert.deepEqual([await status('rides', r2), await status('ride_bookings', a1.booking_id)], ['IN_PROGRESS', 'IN_PROGRESS'], 'one passenger leaving does not end the ride for the other');
await call(DRIVER, `public.advance_ride_booking($1, 'COMPLETED')`, [a1.booking_id]);
assert.equal(await status('rides', r2), 'COMPLETED');
assert.equal((await one(`SELECT count(*)::int c FROM public.ride_status_history WHERE ride_id = $1 AND new_status = 'COMPLETED'`, [r2])).c, 1);
assert.equal((await notices(DRIVER, 'BOOKING_RATE')).length, 2);
for (const t of ['BOOKING_DRIVER_ARRIVING', 'BOOKING_DRIVER_ARRIVED', 'RIDE_STARTED', 'BOOKING_COMPLETED', 'BOOKING_CONFIRMED']) assert.ok((await notices(ANITA, t)).some((x) => x.link === `/customer/ridemate/bookings/${a1.booking_id}`), t);
ok('every passenger boards and leaves on their own; papers are checked again at the start; each notice opens its booking');

const r5 = await ride(60, { instant: true });
const [c5, d5] = [await book(ANITA, r5, P.vja, P.sur), await book(BALA, r5, P.nal, P.hyd)];
await root(`UPDATE public.rides SET departure_at = now() + interval '10 minutes' WHERE id = $1`, [r5]);
await root(`UPDATE public.ride_bookings SET status = 'IN_PROGRESS' WHERE id = $1`, [c5.booking_id]);
await root(`UPDATE public.rides SET status = 'IN_PROGRESS' WHERE id = $1`, [r5]);
await call(DRIVER, `public.advance_ride_booking($1, 'COMPLETED')`, [c5.booking_id]);
assert.equal(await status('rides', r5), 'IN_PROGRESS');
await call(BALA, `public.cancel_ride_booking($1, 'Took a bus')`, [d5.booking_id]);
assert.equal(await status('rides', r5), 'COMPLETED', 'a ride does not stay open when the last passenger cancels');

// --- Messages ring once
const r6 = await ride(80, { instant: true });
const e6 = await book(ANITA, r6, P.vja, P.hyd);
for (const m of ['Hello', 'Are you there?']) await call(ANITA, 'public.send_ride_message($1, $2)', [e6.booking_id, m]);
assert.equal((await notices(DRIVER, 'NEW_MESSAGE')).length, 1);
assert.ok(!(await notices(DRIVER, 'NEW_MESSAGE'))[0].body.includes('Hello'));
await call(DRIVER, 'public.mark_ride_messages_read($1)', [e6.booking_id]);
assert.equal((await one(`SELECT count(*)::int c FROM public.ride_notifications WHERE user_id = $1 AND event_type = 'NEW_MESSAGE' AND NOT is_read`, [DRIVER])).c, 0);
await call(ANITA, `public.send_ride_message($1, 'One more')`, [e6.booking_id]);
assert.equal((await notices(DRIVER, 'NEW_MESSAGE')).length, 2);
ok('unread messages give one notice without their text, and reading the chat clears it');

// --- Trip links
await fails(BALA, 'public.create_ride_trip_share($1)', /NOT_FOUND/, [e6.booking_id]);
const link = await call(ANITA, 'public.create_ride_trip_share($1)', [e6.booking_id]);
assert.match(link.token, /^[0-9a-f]{64}$/);
assert.equal((await one('SELECT count(*)::int c FROM public.ride_trip_shares WHERE encode(token_hash, \'hex\') = $1', [link.token])).c, 0, 'only a hash is stored');
for (const u of [null, ANITA]) await assert.rejects(() => as(u, 'SELECT * FROM public.ride_trip_shares'), /permission denied/);
let trip = await call(null, 'public.get_shared_ride_trip($1)', [link.token]);
assert.deepEqual([trip.traveller, trip.driver, trip.status, trip.registration, trip.position], ['Anita', 'Dev', 'CONFIRMED', 'AP39CD5678', null]);
assert.ok(!/Kumar|Rao|99999|@/.test(JSON.stringify(trip)));
assert.equal(await call(null, 'public.get_shared_ride_trip($1)', ['0'.repeat(64)]), null);
assert.equal(await call(null, 'public.get_shared_ride_trip($1)', ["' OR 1=1"]), null);
await root(`INSERT INTO public.ride_live_locations (ride_id, lat, lon) VALUES ($1, 16.6, 80.5)`, [r6]);
await root(`UPDATE public.ride_bookings SET status = 'IN_PROGRESS', started_at = now() WHERE id = $1`, [e6.booking_id]);
assert.equal((await call(null, 'public.get_shared_ride_trip($1)', [link.token])).position, null, 'no position while live location is switched off');
await root('UPDATE public.ride_feature_flags SET live_location_enabled = true');
assert.equal((await call(null, 'public.get_shared_ride_trip($1)', [link.token])).position.lat, 16.6);
const driverLink = await call(DRIVER, 'public.create_ride_trip_share($1)', [e6.booking_id]);
trip = await call(null, 'public.get_shared_ride_trip($1)', [driverLink.token]);
assert.deepEqual([trip.traveller, trip.driver, trip.from, trip.is_driver], ['Dev', null, 'Benz Circle', true]);
assert.ok(!/Anita|Pickup/.test(JSON.stringify(trip)), 'a driver cannot pass on who the passenger is or where they got in');
assert.equal((await rows(ANITA, 'public.get_ride_trip_shares($1)', [e6.booking_id]))[0].open_count, 3);
assert.equal((await rows(DRIVER, 'public.get_ride_trip_shares($1)', [e6.booking_id])).length, 1);
await fails(DRIVER, 'public.revoke_ride_trip_share($1)', /NOT_FOUND/, [link.id]);
await call(ANITA, 'public.revoke_ride_trip_share($1)', [link.id]);
assert.equal(await call(null, 'public.get_shared_ride_trip($1)', [link.token]), null);
await call(DRIVER, `public.advance_ride_booking($1, 'COMPLETED')`, [e6.booking_id]);
trip = await call(null, 'public.get_shared_ride_trip($1)', [driverLink.token]);
assert.equal(trip.position, null);
assert.ok(new Date(trip.expires_at) - Date.now() < 3700e3, 'the link ends an hour after the trip');
await root(`UPDATE public.ride_trip_shares SET expires_at = now() - interval '1 second'`);
assert.equal(await call(null, 'public.get_shared_ride_trip($1)', [driverLink.token]), null);
await fails(ANITA, 'public.create_ride_trip_share($1)', /INVALID_STATUS/, [e6.booking_id]);
ok('a trip link shows first names and the vehicle, no position while that is off, and stops when revoked or over');

// --- Disputes
const r7 = await ride(90, { instant: true });
const f7 = await book(CHITRA, r7, P.vja, P.hyd);
await fails(CHITRA, `public.open_ride_dispute($1, 'I was at the pickup')`, /INVALID_STATUS/, [f7.booking_id]);
await root(`UPDATE public.ride_bookings SET status = 'NO_SHOW' WHERE id = $1`, [f7.booking_id]);
await fails(CHITRA, `public.open_ride_dispute($1, 'short')`, /VALIDATION_ERROR/, [f7.booking_id]);
await fails(OUTSIDER, `public.open_ride_dispute($1, 'I was at the pickup')`, /NOT_FOUND/, [f7.booking_id]);
await fails(CHITRA, `public.submit_ride_report('dispute', 'around the rule', $1)`, /VALIDATION_ERROR/, [f7.booking_id]);
await call(CHITRA, `public.open_ride_dispute($1, 'I was at the pickup and nobody came')`, [f7.booking_id]);
await fails(CHITRA, `public.open_ride_dispute($1, 'I was at the pickup and nobody came')`, /ALREADY_OPEN/, [f7.booking_id]);
const seenBy = async (u, asRole) => (await rows(u, `public.get_my_ride_bookings('${asRole}', $1)`, [f7.booking_id]))[0].dispute;
assert.deepEqual([(await seenBy(CHITRA, 'passenger')).mine, (await seenBy(DRIVER, 'driver')).mine, (await seenBy(DRIVER, 'driver')).report_reference], [true, false, null]);
const report = (await rows(ADMIN, 'public.get_ride_admin_reports()')).find((x) => x.category === 'dispute');
assert.equal(report.booking_status, 'NO_SHOW');
await fails(CHITRA, `public.resolve_ride_dispute($1, 'CANCELLED_BY_DRIVER', 'I decide')`, /FORBIDDEN_ROLE/, [report.id]);
await fails(ADMIN, `public.resolve_ride_dispute($1, 'CONFIRMED', 'Reopen it')`, /VALIDATION_ERROR/, [report.id]);
await call(ADMIN, `public.resolve_ride_dispute($1, 'CANCELLED_BY_DRIVER', 'Driver admits not coming')`, [report.id]);
assert.equal(await status('ride_bookings', f7.booking_id), 'CANCELLED_BY_DRIVER');
await fails(ADMIN, `public.resolve_ride_dispute($1, NULL, 'Once more')`, /already closed/, [report.id]);
assert.equal((await one(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action = 'RESOLVE_DISPUTE'`)).c, 1);
assert.deepEqual([(await notices(CHITRA, 'BOOKING_DISPUTE_CLOSED')).length, (await notices(DRIVER, 'BOOKING_DISPUTE_CLOSED')).length], [1, 1]);
ok('either side can question how a booking ended, once; only a reviewer can correct it, with a reason and a record');

// --- Repeating names the date in the way
const r8 = await ride(200);
await ride(224.5);
await fails(DRIVER, 'public.repeat_ride($1, $2)', /TIME_CONFLICT: You already have a ride on \d\d \w{3}/, [r8, [time(224), time(248)]]);

// --- Communities
assert.deepEqual(await call(ANITA, 'public.get_ride_communities()'), { enabled: false, communities: [] });
const gate = [{ name: 'Main gate', lat: 16.4419, lon: 80.6226 }];
await fails(ANITA, `public.save_ride_community(NULL, 'Test College', 'college', 'Guntur', 'Andhra Pradesh', true, $1)`, /FORBIDDEN_ROLE/, [JSON.stringify(gate)]);
await fails(ADMIN, `public.save_ride_community(NULL, 'Test College', 'college', 'Guntur', 'Andhra Pradesh', true, $1)`, /meeting point/, [JSON.stringify([{ name: 'Moon', lat: 99, lon: 0 }])]);
const { id: college } = await call(ADMIN, `public.save_ride_community(NULL, 'Test College', 'college', 'Guntur', 'Andhra Pradesh', true, $1)`, [JSON.stringify(gate)]);
const { id: office } = await call(ADMIN, `public.save_ride_community(NULL, 'Test Office', 'workplace', 'Vijayawada', 'Andhra Pradesh', true, '[]')`);
await fails(ANITA, 'public.join_ride_community($1)', /FEATURE_DISABLED/, [office]);
await assert.rejects(() => ride(300, { community: office }), /FORBIDDEN/);
await fails(ANITA, `public.set_ride_feature_flag('college_rides_enabled', true, 'I would like this')`, /FORBIDDEN_ROLE/);
await call(ADMIN, `public.set_ride_feature_flag('college_rides_enabled', true, 'Only in this test database')`);
await fails(ANITA, 'public.join_ride_community($1)', /STUDENT_REQUIRED/, [college]);
for (const u of [DRIVER, ANITA, BALA]) await call(u, 'public.join_ride_community($1)', [office]);
await call(ANITA, 'public.join_ride_community($1)', [office]);
const applicants = (await call(ADMIN, 'public.get_ride_admin_communities()')).people;
assert.equal(applicants.length, 3, 'asking twice does not make two applications');
const appOf = (name) => applicants.find((x) => x.name === name).id;
await fails(DRIVER, `public.review_college_verification($1, 'approved')`, /FORBIDDEN_ROLE/, [appOf('Dev Kumar')]);
for (const name of ['Dev Kumar', 'Anita Rao']) await call(ADMIN, `public.review_college_verification($1, 'approved')`, [appOf(name)]);
await fails(ADMIN, `public.review_college_verification($1, 'rejected')`, /Reason required/, [appOf('Bala S')]);
const inside = await ride(300, { community: office });
const find = (u) => rows(u, 'public.get_matching_rides($1, $2, $3, $4, $5)', [...P.vja, ...P.hyd, time(300)]);
assert.deepEqual([(await find(ANITA)).length, (await find(BALA)).length, (await find(CHITRA)).length], [1, 0, 0]);
await fails(BALA, 'public.get_ride_details($1)', /NOT_FOUND/, [inside]);
assert.equal((await call(ANITA, 'public.get_ride_details($1)', [inside])).community, 'Test Office');
await assert.rejects(() => book(CHITRA, inside, P.vja, P.hyd), /RIDE_UNAVAILABLE/);
assert.equal((await as(BALA, 'SELECT id FROM public.rides WHERE id = $1', [inside])).length, 0, 'also not by reading the table');
await wish(ANITA, P.vja, P.hyd, 300, { community: office });
await assert.rejects(() => wish(CHITRA, P.vja, P.hyd, 300, { community: office }), /FORBIDDEN/);
assert.equal((await rows(DRIVER, 'public.get_requests_for_ride($1)', [inside])).length, 1);
await call(ADMIN, `public.revoke_college_verification($1, 'Left the company')`, [appOf('Anita Rao')]);
assert.equal((await find(ANITA)).length, 0);
await root('UPDATE public.ride_feature_flags SET college_rides_enabled = false');
assert.equal((await rows(DRIVER, 'public.get_requests_for_ride($1)', [inside])).length, 0);
await fails(ANITA, `public.submit_college_verification($1, 'X1')`, /permission denied/, [office]);
for (const f of ['public.get_ride_communities()', `public.create_ride_trip_share('${a1.booking_id}')`, 'public.get_my_sent_ride_invites()']) await fails(null, f, /permission denied/);
ok('community rides and requests exist only for approved members, are refused by the database for others, and vanish when switched off');

// The website asks for its switches in one question. One column without a right refuses all of them, so ask with the website's own list.
const asked = readFileSync(new URL('../../src/services/rideBookingService.js', import.meta.url), 'utf8').match(/from\('ride_feature_flags'\)\.select\('([^']+)'\)/)[1];
for (const u of [null, BALA]) assert.equal((await as(u, `SELECT ${asked} FROM public.ride_feature_flags WHERE id = 1`)).length, 1);
for (const c of ['payments_enabled', 'car_paise_per_km', 'updated_by']) await assert.rejects(() => as(null, `SELECT ${c} FROM public.ride_feature_flags`), /permission denied/);
ok('a visitor can read the switches that the website shows, and nothing else from that table');

await db.close();
console.log('ALL RIDEMATE RIDE TESTS PASSED');
