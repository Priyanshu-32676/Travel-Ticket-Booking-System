// Settlements, transfers that came back, the overview numbers, the monthly map quota and the driver's choice of road.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { UPI_ARGS, refOf, BOOTSTRAP, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, STAFF, BOSS, CLERK] = [1, 2, 3, 4, 5, 6].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await root(sql, params))[0] ?? {})[0];
async function call(user, expr, params, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(`SELECT ${expr} AS r`, params)).rows[0].r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = '';"); }
}
const fails = (p, re) => assert.rejects(p, re);
const ok = (m) => console.log(`PASS: ${m}`);
for (const u of [DRIVER, ANITA, BALA, STAFF, BOSS, CLERK]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root("INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, '9999999999') ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone", [u, u === BOSS ? 'Office Boss' : 'Test Person']);
}
for (const u of [STAFF, BOSS, CLERK]) await root("INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [u]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, false), ($2, true)', [STAFF, BOSS]);
for (const f of ['membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled']) await call(BOSS, `public.set_ride_feature_flag('${f}', true, 'Approved for this test')`);

// The three website policies are published by administrators, through the function only.
await root("INSERT INTO public.agency_settings (agency_name, phone, email) SELECT 'Office', '9999999999', 'office@example.com' WHERE NOT EXISTS (SELECT 1 FROM public.agency_settings)");
await fails(call(ANITA, "public.publish_agency_policy('terms', 'Mine')"), /FORBIDDEN_ROLE/);
await fails(call(CLERK, "public.publish_agency_policy('address', 'x')"), /VALIDATION_ERROR/);
await call(CLERK, "public.publish_agency_policy('privacy', ' Final text ')");
assert.deepEqual(await root('SELECT terms_and_conditions t, privacy_policy p, refund_policy r FROM public.agency_settings'), [{ t: null, p: 'Final text', r: null }]);
await call(CLERK, "public.publish_agency_policy('privacy', '')");
assert.equal(await val('SELECT privacy_policy FROM public.agency_settings'), null);
assert.equal(await val("SELECT count(*)::int FROM public.audit_logs WHERE action = 'PUBLISH_POLICY'"), 2);
ok('administrators publish and take back website policies, members cannot');

for (const [u, name] of [[DRIVER, 'Dev Kumar'], [ANITA, 'Anita Rao'], [BALA, 'Bala Reddy']]) {
  await call(u, `public.register_ride_member('${name}', 'v1', true, true)`);
  await db.exec(memberPapers(u));
  await call(BOSS, `public.review_ride_membership('${u}', 'active', 'ok')`);
}
for (const s of ['Andhra Pradesh', 'Telangana']) await call(BOSS, `public.set_ride_region('${s}', true, true, true, true, 'Approved for this test')`);
const { vehicle_id: car } = await call(DRIVER, "public.register_ride_vehicle('sedan', 'Maruti', 'Dzire', 'AP39CD5678', 'White', 'Petrol', 5)");
await db.exec(licence(DRIVER) + vehiclePapers(DRIVER, car));
await call(BOSS, `public.review_ride_vehicle('${car}', 'approved', 'ok')`);

// 1. The road: Ola's first road stays the default, and only a road the server fetched can be chosen.
const VJA = [16.50620, 80.64800], HYD = [17.38500, 78.48670];
const main = { distanceMeters: 275000, durationSeconds: 16200, coordinates: [VJA, [16.85, 80.1], HYD] }, other = { distanceMeters: 298000, durationSeconds: 15900, coordinates: [VJA, [17.1, 80.0], HYD] };
await root("SELECT public.geo_finish('route', $1, $2, 200)", [{ w: [VJA, HYD] }, { route: main, others: [other] }]);
let hours = 24;
const ride = async () => (await call(DRIVER, "public.create_ride($1, 'Benz Circle', 'Vijayawada', $2, $3, 'Ameerpet', 'Hyderabad', $4, $5, now() + make_interval(hours => $6), 1, 3, 1000, 'PUBLIC', true)", [car, ...VJA, ...HYD, hours += 20])).ride_id;
const setup = (r, more = {}) => call(DRIVER, 'public.configure_ride($1, NULL, $2)', [r, { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', instant_booking: true, ...more }]);
const metres = (r) => val('SELECT route_distance_meters FROM public.rides WHERE id = $1', [r]);
const r1 = await ride();
await setup(r1); assert.equal(Number(await metres(r1)), 275000);
await setup(r1, { route_meters: 298000 }); assert.equal(Number(await metres(r1)), 298000);
assert.equal((await call(DRIVER, `public.get_ride_for_edit('${r1}')`)).route_meters, 298000);
await setup(r1, { route_meters: 275000 }); assert.equal(Number(await metres(r1)), 275000);
await fails(setup(r1, { route_meters: 999999 }), /ROUTE_REQUIRED/);
await setup(r1, { route_meters: 'long' }); assert.equal(Number(await metres(r1)), 275000);
ok('the first road of the map service is the default, another of its roads can be chosen, an invented one cannot');

// 2. Settlements. Payments are written directly; how they come about is tested in ridemate_payments_pglite.mjs.
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);
let n = 0;
await db.exec('ALTER TABLE public.ride_payments DISABLE TRIGGER ride_acceptance');
async function paid(who, { mode = 'live', fee = 5000, discount = 0, gateway = 700 } = {}) {
  const r = await ride(); await setup(r); n += 1;
  await db.exec('SET session_replication_role = replica');
  const b = await val(`INSERT INTO public.ride_bookings (booking_reference, ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, status, idempotency_key, expires_at, contribution_paise, platform_fee_paise, transaction_fee_paise, discount_paise, payment_timing)
    VALUES ($1, $2, $3, 1, 'Start', 17, 80, 'End', 17, 79, 0, 1, 'COMPLETED', gen_random_uuid(), now(), 25000, $4, 0, $5, 'after') RETURNING id`, [`RB-T${n}`, r, who, fee, discount]);
  await db.exec('SET session_replication_role = origin');
  return { b, p: await val(`INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise, state, mode, gateway_order_id, gateway_payment_id, gateway_fee_paise, paid_at) VALUES ($1, $2, $3, $4, $5, 'payout_due', $6, $7, $8, $9, now()) RETURNING id`,
    [b, who, DRIVER, 25000 + fee, fee, mode, `order_S${n}`, `pay_S${n}`, gateway]) };
}
const a = await paid(ANITA, { discount: 2000 }), b = await paid(BALA), trial = await paid(ANITA, { mode: 'test' });
const list = (who, args = '') => call(who, `public.get_ride_settlements(${args})`);
for (const who of [ANITA, DRIVER, CLERK]) { await fails(list(who), /FORBIDDEN_ROLE/); await fails(call(who, 'public.export_ride_settlements()'), /FORBIDDEN_ROLE/); }
await fails(call(ANITA, 'public.get_ride_settlements()', [], 'anon'), /permission denied/);
let s = await list(STAFF);
assert.equal(s.count, 3); assert.equal(s.super, false);
assert.deepEqual(s.totals, { paid: 60000, fees: 10000, refunded: 0, to_send: 50000, sent: 0 }, 'test money is not in the totals');
const line = s.rows.find((x) => x.id === a.p);
assert.deepEqual([line.amount_paise, line.share_paise, line.discount_paise, line.payable_paise, line.payout_upi, line.driver, line.passenger], [30000, 25000, 2000, 25000, 'de•••@okbank', 'Dev Kumar', 'Anita Rao'], 'a coupon does not touch the share of the driver');
assert.ok(!JSON.stringify(s).includes('enc:v1:'));
const found = async (q, state = 'all') => (await list(STAFF, `'${state}', NULL, NULL, '${q}'`)).rows.map((x) => x.id);
assert.deepEqual(await found('pay_S2'), [b.p]); assert.deepEqual(await found('bala'), [b.p]); assert.equal((await found('dev ku')).length, 3); assert.equal((await found('%')).length, 0);
assert.equal((await list(STAFF, "'all', '2020-01-01', '2020-01-31'")).count, 0);
const done = (who, x, utr) => call(who, `public.mark_ride_payout_done('${x.p}', '${utr}', 25000, '${refOf('dev.kumar@okbank')}')`);
await done(BOSS, a, '412345678901');
await fails(done(BOSS, a, '412345678902'), /INVALID_STATUS/);
await fails(done(BOSS, b, '412345678901'), /UTR/);
s = await list(STAFF, "'payout_done'");
assert.deepEqual([s.rows[0].payout_utr, s.rows[0].payout_paise, s.rows[0].payout_admin, s.totals.sent], ['412345678901', 25000, 'Office Boss', 25000]);
assert.deepEqual(await found('412345678901'), [a.p]);
ok('settlements: search, dates, totals without test money, the UTR and who recorded it');

// 3. The bank sends a transfer back
const back = (who, x, why = 'Wrong UPI ID') => call(who, `public.return_ride_payout('${x.p}', '${why}')`);
await fails(back(STAFF, a), /FORBIDDEN/); await fails(back(DRIVER, a), /FORBIDDEN/);
await fails(back(BOSS, a, 'no'), /VALIDATION_ERROR/); await fails(back(BOSS, b), /INVALID_STATUS/);
await back(BOSS, a); await fails(back(BOSS, a), /INVALID_STATUS/);
s = await list(STAFF, "'returned'");
assert.deepEqual([s.count, s.rows[0].state, s.rows[0].payout_utr, s.rows[0].returns[0].utr], [1, 'payout_due', null, '412345678901']);
await fails(done(BOSS, a, '412345678901'), /came back/); await fails(done(BOSS, b, '412345678901'), /came back/);
await done(BOSS, a, '412345678903');
assert.equal(await val("SELECT count(*)::int FROM public.ride_admin_audit WHERE action = 'PAYOUT_CAME_BACK'"), 1);
assert.equal(await val("SELECT count(*)::int FROM public.ride_notifications WHERE user_id = $1 AND title = 'A transfer came back'", [DRIVER]), 1);
await fails(call(STAFF, '(SELECT count(*) FROM public.ride_payout_returns)'), /permission denied/);
const file = await call(STAFF, "public.export_ride_settlements('all')");
assert.equal(file.length, 3); assert.ok(!('driver_phone' in file[0]));
assert.equal(await val("SELECT (details->>'rows')::int FROM public.ride_admin_audit WHERE action = 'EXPORT_SETTLEMENTS'"), 3);
ok('a returned transfer is due again, its UTR is never accepted twice, and an export is written down');

// 4. The overview of all services
const day = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
const numbers = (who, from = day, to = day) => call(who, `public.get_control_numbers('${from}', '${to}')`);
await fails(numbers(ANITA), /FORBIDDEN_ROLE/); await fails(numbers(CLERK, '2020-01-01', '2026-01-01'), /VALIDATION_ERROR/); await fails(numbers(CLERK, day, '2020-01-01'), /VALIDATION_ERROR/);
// Bookings as they stand after the normal steps; the steps themselves are tested elsewhere.
const booking = (status) => val(`INSERT INTO public.bookings (customer_id, travel_type, source, destination, journey_date, passenger_count, status) VALUES ($1, 'Train', 'A town', 'B town', current_date + 9, 1, $2) RETURNING id`, [ANITA, status]);
await booking('request_submitted');
async function train(status, { cost = null, refund = 0 } = {}) {
  await db.exec('SET session_replication_role = replica');
  const k = await booking(status); n += 1;
  const q = await val(`INSERT INTO public.quotations (booking_id, amount, service_charge, valid_until, created_by) VALUES ($1, 1000, 100, now() + interval '1 day', $2) RETURNING id`, [k, BOSS]);
  await root(`INSERT INTO public.payments (booking_id, customer_id, quotation_id, amount, status, verified_at, utr_number, gateway_refunded_paise) VALUES ($1, $2, $3, 1100, 'verified', now(), $4, $5)`, [k, ANITA, q, `UTR0000000${n}`, refund]);
  if (cost !== null) await root(`INSERT INTO public.tickets (booking_id, file_path, file_name, uploaded_by, actual_ticket_cost) VALUES ($1, $2, 'ticket.pdf', $3, $4)`, [k, `x/${k}.pdf`, BOSS, cost]);
  await db.exec('SET session_replication_role = origin');
}
await train('confirmed', { cost: 950 }); await train('payment_verified'); await train('cancelled', { refund: 110000 });
const c = await numbers(CLERK);
const of = (x) => c.services.find((y) => y.service === x);
assert.deepEqual(c.services.map((x) => x.service), ['Train', 'Flight', 'Bus', 'RideMate']);
const T = of('Train'), R = of('RideMate');
assert.deepEqual([T.requests, T.confirmed, T.payments, T.gross, T.refunded, T.supplier, T.guessed, T.gateway, T.gateway_unknown, T.net], [4, 1, 3, 330000, 110000, 195000, 1, 0, 3, 25000]);
assert.deepEqual([R.payments, R.gross, R.supplier, R.gateway, R.coupon, R.net], [2, 60000, 50000, 1400, 2000, 8600], 'the share of the driver is never revenue');
assert.deepEqual([c.now.to_book, c.now.to_book_paise, c.now.new_requests, c.now.settlements, c.now.settlements_paise], [1, 100000, 1, 1, 25000]);
assert.deepEqual([c.days.length, c.days[0].gross], [1, 390000]);
assert.equal((await numbers(CLERK, '2020-01-01', '2020-01-31')).services[0].gross, 0);
ok('the overview keeps ticket prices, fuel shares, refunds and charges apart from what is left');

// 5. The monthly map quota
const count = (k) => root("INSERT INTO private.geo_usage (day, op, provider_calls) VALUES ((now() AT TIME ZONE 'UTC')::date, 'route', $1) ON CONFLICT (day, op) DO UPDATE SET provider_calls = EXCLUDED.provider_calls", [k]);
const warn = () => val('SELECT private.warn_map_quota()');
await count(69999); assert.equal(await warn(), 0);
await count(70000); assert.equal(await warn(), 1); assert.equal(await warn(), 0);
await count(86000); assert.equal(await warn(), 1); await count(99000); assert.equal(await warn(), 1); assert.equal(await warn(), 0);
assert.equal(await val("SELECT count(*)::int FROM public.ride_notifications WHERE title LIKE 'Map quota%' AND user_id <> $1", [BOSS]), 0);
const g = await call(STAFF, 'public.get_geo_usage()');
assert.deepEqual(g.types.find((x) => x.op === 'route'), { op: 'route', calls: 99000, free: 100000 });
assert.ok(new Date(g.resets_at) > new Date());
await fails(call(ANITA, 'public.get_geo_usage()'), /FORBIDDEN_ROLE/);
ok('the map quota warns the Super Admins once at 70, 85 and 95 percent');
await db.close();
