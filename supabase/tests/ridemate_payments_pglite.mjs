// RideMate contributions: limit, payment, refund and payout rules, with every migration applied.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { UPI_ARGS, refOf, BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, OUTSIDER, ADMIN] = [1, 2, 3, 4, 5].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, sql, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
}
const call = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params))[0]?.r;
async function service(expr) {
  await db.exec('SET ROLE service_role');
  try { return (await db.query(`SELECT ${expr} AS r`)).rows[0].r; } finally { await db.exec('RESET ROLE'); }
}
const fails = (promise, re) => assert.rejects(() => promise, re);
const ok = (m) => console.log(`PASS: ${m}`);

for (const u of [DRIVER, ANITA, BALA, OUTSIDER, ADMIN]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9999999999') ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone`, [u]);
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);
const flag = (f, on) => call(ADMIN, `public.set_ride_feature_flag('${f}', ${on}, 'Approved for this test')`);
for (const f of ['membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled']) await flag(f, true);
for (const u of [DRIVER, ANITA, BALA, OUTSIDER]) {
  await call(u, `public.register_ride_member('Test Person', 'v1', true, true)`);
  await db.exec(memberPapers(u));
  await call(ADMIN, `public.review_ride_membership('${u}', 'active', 'ok')`);
}
for (const s of ['Andhra Pradesh', 'Telangana']) await call(ADMIN, `public.set_ride_region('${s}', true, true, true, true, 'Approved for this test')`);
const { vehicle_id: car } = await call(DRIVER, `public.register_ride_vehicle('sedan', 'Maruti', 'Dzire', 'AP39CD5678', 'White', 'Petrol', 5)`);
await db.exec(licence(DRIVER) + vehiclePapers(DRIVER, car));
await call(ADMIN, `public.review_ride_vehicle('${car}', 'approved', 'ok')`);
const VJA = [16.5062, 80.648], MID = [17.14, 79.62], HYD = [17.385, 78.4867];
await cacheRoute(db, [VJA, [16.85, 80.1], MID, HYD]);
async function draft(hours, seats = 3) {
  const r = await call(DRIVER, `public.create_ride($1, 'Benz Circle', 'Vijayawada', $2, $3, 'Ameerpet', 'Hyderabad', $4, $5, now() + make_interval(hours => $6), 1, $7, 1000, 'PUBLIC', true)`,
    [car, ...VJA, ...HYD, hours, seats]);
  await call(DRIVER, 'public.configure_ride($1, $2, $3)', [r.ride_id, { coordinates: [VJA, [16.85, 80.1], MID, HYD], duration_seconds: 16200 },
    { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', instant_booking: true }]);
  return r.ride_id;
}
const share = (ride, paise, who = DRIVER) => call(who, `public.set_ride_contribution('${ride}', ${paise})`);
const publish = (ride) => call(DRIVER, `public.publish_ride('${ride}')`);
let n = 0;
const book = (who, ride, a = VJA, b = HYD, seats = 1) => call(who, `public.request_ride_booking($1, $2, 'Pickup', $3, $4, 'Drop', $5, $6, NULL, $7)`,
  [ride, seats, ...a, ...b, `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`]);
const state = async (b) => (await root('SELECT * FROM public.ride_payments WHERE booking_id = $1', [b]))[0];
const seen = (who, b) => call(who, `public.get_ride_booking_payment('${b}')`);

// --- Off by default
const ride = await draft(5);
await share(ride, 0);
await fails(share(ride, 10000), /FEATURE_DISABLED/);
await flag('payments_enabled', true);
await fails(share(ride, 10000), /TEST_RIDE/); // Sandbox: switched on, but only for testers
const mode = (value, note = 'Decided by the owner') => call(ADMIN, 'public.set_ride_payment_mode($1, $2)', [value, note]);
await mode('live');
// These tests use many fixed amounts. ridemate_fare_pglite.mjs tests the range around the average.
await call(ADMIN, `public.set_ride_fare_rules((SELECT mileage_limits FROM public.ride_feature_flags), 100, 0, 'Any amount up to the average')`);
ok('contributions are off until a Super Admin switches live payments on');

// --- The limit
await fails(share(ride, 10000), /PAYOUT_REQUIRED/);
await fails(call(DRIVER, `public.save_ride_payout_account('Dev', 'plain@okbank', 'pl•••@okbank')`), /VALIDATION_ERROR/);
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);
assert.equal((await as(ANITA, 'SELECT * FROM public.ride_payout_accounts')).length, 0);
const { route_distance_meters: metres } = (await root('SELECT route_distance_meters FROM public.rides WHERE id = $1', [ride]))[0];
const cap = Math.floor((metres / 1000) * 800 / 4 / 100) * 100; // driver + 3 seats
await fails(share(ride, cap + 100), new RegExp(`at most ₹${cap / 100} per seat`));
await fails(share(ride, 150), /whole rupee/);
await fails(share(ride, 100, ANITA), /NOT_FOUND/);
assert.equal((await share(ride, cap)).max_paise, cap);
assert.ok(cap * 3 < (metres / 1000) * 800, 'the driver always bears a share');
await publish(ride);
await fails(share(ride, 100), /only before publishing/);
await fails(call(DRIVER, `public.update_ride('${ride}', NULL, 4)`), /CONTRIBUTION_TOO_HIGH/);
await fails(as(DRIVER, `UPDATE public.rides SET contribution_paise = 999900 WHERE id = '${ride}'`), /permission denied/);
const { fare: shown, ...price } = (await call(ANITA, `public.get_ride_contributions(ARRAY['${ride}']::uuid[])`))[ride];
assert.deepEqual(price, { share_paise: cap, fee_paise: Math.ceil(cap * 0.2), transaction_paise: 200, tax_percent: 0, travelling: 0, test: false, timing: 'after' });
assert.deepEqual([shown.basis, shown.cost_paise, shown.occupants, shown.seats], ['rate', Math.round((metres / 1000) * 800), 1, 3]); // no fuel price entered
ok('the share is capped by distance and people, needs a UPI ID, and is fixed once published');

// --- Booking and paying
const a = (await book(ANITA, ride)).booking_id;
const b = (await book(BALA, ride, MID, HYD)).booking_id;
const owed = await seen(ANITA, a);
const fee = Math.round(cap * 0.2) + 200; // 20 % for a car, and ₹2 once per booking
assert.deepEqual([owed.amount_paise, owed.share_paise, owed.platform_fee_paise, owed.transaction_fee_paise, owed.state, owed.enabled],
  [cap + fee, cap, fee - 200, 200, 'unpaid', true]);
const part = await seen(BALA, b);
assert.ok(part.share_paise < cap);
assert.deepEqual([part.platform_fee_paise, part.transaction_fee_paise], [Math.round(part.share_paise * 0.2), 200]);
const drivers = await seen(DRIVER, a);
assert.equal(drivers.amount_paise, cap);
assert.ok(!('platform_fee_paise' in drivers), 'the driver sees only their own share');
assert.equal(await seen(OUTSIDER, a), null);
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [ride]);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${a}')`), /INVALID_STATUS/); // nothing can be paid before the ride
await fails(call(ANITA, `public.reserve_ride_payment('${ANITA}', '${a}')`), /permission denied/);
await fails(call(ANITA, `public.record_ride_payment('order_1', 'pay_1', 100, 'INR', 'upi', now())`), /permission denied/);
await fails(as(ANITA, 'SELECT * FROM public.ride_payments'), /permission denied/);
await fails(service(`public.reserve_ride_payment('${BALA}', '${a}')`), /NOT_FOUND/);

async function pay(who, booking, tag) {
  let o = await service(`public.reserve_ride_payment('${who}', '${booking}')`);
  // Without keys the empty reservation is taken back, and only that: not by a member, and not once there is an order.
  await fails(call(who, `public.release_ride_payment('${o.id}')`), /permission denied/);
  assert.equal(await service(`public.release_ride_payment('${o.id}')`), true);
  o = await service(`public.reserve_ride_payment('${who}', '${booking}')`);
  await root(`UPDATE public.ride_payments SET gateway_order_id = 'order_${tag}', state = 'ready' WHERE id = $1`, [o.id]);
  assert.equal(await service(`public.release_ride_payment('${o.id}')`), false);
  return { ...o, capture: (amount = o.amount_paise, p = `pay_${tag}`) => service(`public.record_ride_payment('order_${tag}', '${p}', ${amount}, 'INR', 'upi', now())`) };
}
// The ride starts without payment, and the passenger hears the total when it is over.
const travel = async (who, booking) => {
  const { code } = await call(who, `public.issue_ride_start_code('${booking}')`);
  await call(DRIVER, `public.advance_ride_booking('${booking}', 'DRIVER_ARRIVED')`);
  await call(DRIVER, `public.verify_ride_start_code('${booking}', '${code}')`);
  await fails(service(`public.reserve_ride_payment('${who}', '${booking}')`), /INVALID_STATUS/);
  await call(DRIVER, `public.advance_ride_booking('${booking}', 'COMPLETED')`);
};
const reminders = (booking) => root(`SELECT user_id, body, link FROM public.ride_notifications WHERE event_type = 'PAYMENT_DUE' AND dedupe_key = 'pay:' || $1::text`, [booking]);
assert.equal((await reminders(a)).length, 0);
await travel(ANITA, a);
const [told, ...more] = await reminders(a);
assert.equal(more.length, 0);
assert.equal(told.user_id, ANITA);
assert.ok(told.body.includes((await root('SELECT private.rupees_text($1) t', [cap + fee]))[0].t), 'the message names the total');
assert.ok(told.link.endsWith(a));
ok('the ride starts without payment, and the passenger is told the total after it');

const pa = await pay(ANITA, a, 'A');
assert.equal(pa.fresh, true);
assert.equal(pa.amount_paise, cap + fee, 'one payment for the share and the fee');
assert.equal((await service(`public.reserve_ride_payment('${ANITA}', '${a}')`)).fresh, false);
await fails(pa.capture(100), /PAYMENT_MISMATCH/);
await pa.capture();
await pa.capture();
await fails(pa.capture(pa.amount_paise, 'pay_OTHER'), /PAYMENT_MISMATCH/);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${a}')`), /ALREADY_PAID/);
assert.equal((await seen(DRIVER, a)).state, 'payout_due');
ok('only the passenger can pay, once, and only the exact amount is accepted');

// --- Ride finished: driver payout
const due = await state(a);
assert.equal(due.state, 'payout_due');
await fails(call(DRIVER, 'public.get_ride_admin_payments()'), /FORBIDDEN_ROLE/);
const [row] = (await as(ADMIN, 'SELECT public.get_ride_admin_payments() AS r')).map((x) => x.r);
assert.deepEqual([row.amount_paise, row.fee_paise, row.payable_paise, row.payout_upi], [cap + fee, fee, cap, 'de•••@okbank']);
const done = (who, utr, paise = cap) => call(who, `public.mark_ride_payout_done('${due.id}', '${utr}', ${paise}, '${refOf('dev.kumar@okbank')}')`);
await fails(done(DRIVER, '412345678901'), /FORBIDDEN_ROLE/);
await fails(done(ADMIN, 'x'), /UTR/);
await fails(done(ADMIN, '412345678901', cap - 100), /PAYMENT_CHANGED/);
await fails(done(ADMIN, '412345678901', cap + fee), /PAYMENT_CHANGED/);
await fails(call(ADMIN, `public.mark_ride_payout_done('${due.id}', '412345678901', ${cap}, '${refOf('other@okbank')}')`), /UPI ID has changed/);
await fails(call(DRIVER, `public.open_ride_payout_upi('${due.id}')`), /FORBIDDEN_ROLE/);
assert.equal((await call(ADMIN, `public.open_ride_payout_upi('${due.id}')`)).ref, refOf('dev.kumar@okbank'));
assert.equal((await root(`SELECT count(*)::int n FROM public.ride_verification_audit WHERE action = 'OPEN_PAYOUT_UPI'`))[0].n, 1);
await done(ADMIN, '412345678901');
await fails(done(ADMIN, '412345678902'), /INVALID_STATUS/);
assert.equal((await seen(DRIVER, a)).payout_utr, '412345678901');
assert.equal((await seen(ANITA, a)).payout_utr, null);
ok('a paid ride becomes one payout, recorded by a reviewer with a UTR');

// --- Paid, and a reviewer decides to send the money back to the passenger
await travel(BALA, b);
const pb = await pay(BALA, b, 'B');
await pb.capture();
await fails(call(BALA, `public.resolve_ride_payment('${(await state(b)).id}', 'refund_due', 'I want it back')`), /FORBIDDEN_ROLE/);
await call(ADMIN, `public.resolve_ride_payment('${(await state(b)).id}', 'refund_due', 'The vehicle broke down')`);
assert.equal((await state(b)).state, 'refund_due');
const back = (await as(ADMIN, 'SELECT public.get_ride_admin_payments() AS r')).map((x) => x.r).find((r) => r.state === 'refund_due');
assert.equal(back.payable_paise, pb.amount_paise, 'the fee is refunded too');
await service(`public.record_ride_refund('pay_B', 100)`);
assert.equal((await state(b)).state, 'refund_due');
await service(`public.record_ride_refund('pay_B', ${pb.amount_paise})`);
assert.equal((await state(b)).state, 'refunded');
const ride2 = await draft(40);
await share(ride2, 20000);
await publish(ride2);
const never = (await book(ANITA, ride2)).booking_id;
await call(ANITA, `public.cancel_ride_booking('${never}', 'Plans changed')`);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${never}')`), /INVALID_STATUS/);
assert.equal(await state(never), undefined, 'a cancelled booking never has a payment');
// The booking is corrected while the passenger is paying: the money goes back.
const late = (await book(ANITA, ride2)).booking_id;
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [ride2]);
await travel(ANITA, late);
const pl = await pay(ANITA, late, 'L');
await call(ANITA, `public.open_ride_dispute('${late}', 'The driver never came to the pickup')`);
const [{ id: report }] = await root('SELECT id FROM public.ride_safety_reports WHERE booking_id = $1', [late]);
await call(ADMIN, `public.resolve_ride_dispute('${report}', 'CANCELLED_BY_DRIVER', 'The ride did not take place')`);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${late}')`), /INVALID_STATUS/);
await pl.capture();
assert.equal((await state(late)).state, 'refund_due');
ok('a reviewer can refund, a cancelled booking costs nothing, and money that arrives late goes back');

// --- No-show is decided by a reviewer
// Not charged for a no-show. If a completed ride is corrected to a no-show while the money is on its way, a reviewer decides.
const rideM = await draft(60);
await share(rideM, 20000);
await publish(rideM);
const missed = (await book(BALA, rideM)).booking_id;
await root(`UPDATE public.rides SET departure_at = now() - interval '1 hour' WHERE id = $1`, [rideM]);
await call(DRIVER, `public.advance_ride_booking('${missed}', 'DRIVER_ARRIVED')`);
await root(`UPDATE public.ride_bookings SET arrived_at = now() - interval '1 hour' WHERE id = $1`, [missed]);
await call(DRIVER, `public.advance_ride_booking('${missed}', 'NO_SHOW')`);
await fails(service(`public.reserve_ride_payment('${BALA}', '${missed}')`), /INVALID_STATUS/);
assert.equal((await reminders(missed)).length, 0);
const ride3 = await draft(80);
await share(ride3, 20000);
await publish(ride3);
const ns = (await book(BALA, ride3)).booking_id;
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [ride3]);
await travel(BALA, ns);
const pn = await pay(BALA, ns, 'N');
await call(DRIVER, `public.open_ride_dispute('${ns}', 'The passenger did not come to the pickup')`);
const [{ id: noShow }] = await root('SELECT id FROM public.ride_safety_reports WHERE booking_id = $1', [ns]);
await call(ADMIN, `public.resolve_ride_dispute('${noShow}', 'NO_SHOW', 'The passenger was not in the car')`);
await pn.capture();
const hold = await state(ns);
assert.equal(hold.state, 'on_hold');
await fails(call(ADMIN, `public.resolve_ride_payment('${hold.id}', 'refunded', 'Driver was late')`), /INVALID_STATUS/);
await call(ADMIN, `public.resolve_ride_payment('${hold.id}', 'refund_due', 'Driver was late')`);
assert.equal((await state(ns)).state, 'refund_due');
ok('a no-show is not charged, and doubtful money waits for a reviewer');

// --- Repeats keep the share; switching off stops new payments but strands nobody
const src = await draft(100);
await share(src, 20000);
await publish(src);
await call(DRIVER, `public.repeat_ride('${src}', ARRAY[now() + interval '124 hours'])`);
assert.equal((await root(`SELECT count(*)::int c FROM public.rides WHERE contribution_paise = 20000 AND status = 'PUBLISHED' AND departure_at > now()`))[0].c, 2);
const open = (await book(ANITA, src)).booking_id;
await flag('payments_enabled', false);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${open}')`), /FEATURE_DISABLED/);
await fails(book(BALA, src), /FEATURE_DISABLED/);
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [src]);
assert.match((await call(ANITA, `public.issue_ride_start_code('${open}')`)).code, /^\d{6}$/);
const free = await draft(200);
await publish(free);
const f = (await book(BALA, free)).booking_id;
assert.equal((await seen(BALA, f)).amount_paise, 0);
ok('repeats keep the share; switching off blocks new payments; free rides work as before');

await fails(call(DRIVER, `public.set_ride_contribution_rates(900, 300, 'Petrol price changed')`), /FORBIDDEN_ROLE/);
await call(ADMIN, `public.set_ride_contribution_rates(900, 300, 'Petrol price changed')`);
assert.ok((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action IN ('RECORD_PAYOUT', 'RESOLVE_PAYMENT', 'SET_RATES')`))[0].c === 4); // one payout, two refund decisions, one new rate
ok('money decisions are written to the audit log');

await flag('payments_enabled', true);
const old = await draft(300);
await share(old, 50000);
await publish(old);
await call(ADMIN, `public.set_ride_contribution_rates(100, 50, 'Lowered for this test')`);
await call(DRIVER, `public.update_ride('${old}', NULL, 2)`);
await call(DRIVER, `public.update_ride('${old}', NULL, 3)`); // the cost stays as published, so the same seats are fine again
await fails(call(DRIVER, `public.update_ride('${old}', NULL, 4)`), /CONTRIBUTION_TOO_HIGH/);
ok('lowering the limit later does not lock the driver out of a published ride');

// --- Platform fee: only reviewers change it, published rides keep theirs, two-wheelers have their own rate
await fails(call(DRIVER, `public.set_ride_platform_fee(10, 5, 100, 'Trying it out')`), /FORBIDDEN_ROLE/);
await fails(call(ADMIN, `public.set_ride_platform_fee(101, 5, 100, 'Too much for this')`), /0 to 100 percent/);
await call(ADMIN, `public.set_ride_platform_fee(10, 5, 100, NULL)`); // a reason is optional
await call(ADMIN, `public.set_ride_platform_fee(10, 5, 100, 'Checked with the owner', 5.5)`);
const kept = (await call(ANITA, `public.get_ride_contributions(ARRAY['${old}']::uuid[])`))[old];
assert.deepEqual([kept.fee_paise, kept.transaction_paise], [10000, 200]);
await call(ADMIN, `public.set_ride_contribution_rates(800, 250, 'Back to the start')`);
const next = await draft(350);
await share(next, 10000);
await publish(next);
assert.deepEqual((await call(ANITA, `public.get_ride_contributions(ARRAY['${next}']::uuid[])`))[next], { share_paise: 10000, fee_paise: 1000, transaction_paise: 100, tax_percent: 0, travelling: 0, fare: (await root('SELECT fare FROM public.rides WHERE id = $1', [next]))[0].fare, test: false, timing: 'after' });
await root(`UPDATE public.ride_vehicles SET vehicle_type = 'scooter', registered_seating_capacity = 2 WHERE id = (SELECT vehicle_id FROM public.rides WHERE id = $1)`, [next]);
await root(`UPDATE public.rides SET status = 'DRAFT' WHERE id = $1`, [next]);
await root(`UPDATE public.rides SET contribution_paise = 1000, seats_offered = 1, status = 'PUBLISHED' WHERE id = $1`, [next]);
assert.equal((await root('SELECT platform_fee_percent::float8 AS p FROM public.rides WHERE id = $1', [next]))[0].p, 5.5);
assert.deepEqual((await root(`SELECT private.rupees_text(24200) a, private.rupees_text(2916) b, private.rupees_text(50) c`))[0], { a: '₹242', b: '₹29.16', c: '₹0.50' });
ok('the platform fee is fixed on publishing, differs for two-wheelers, and never touches the driver share');

// --- Many states in one decision
const regions = (states, note = 'Decided by the owner today') => `public.set_ride_regions(${states}, true, true, false, true, '${note}')`;
await fails(call(DRIVER, regions(`ARRAY['Kerala']`)), /FORBIDDEN_ROLE/);
await fails(call(ADMIN, regions(`ARRAY[]::text[]`)), /Choose at least one state/);
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_regions WHERE state IN ('kerala', 'goa')`))[0].c, 0);
await call(ADMIN, regions(`ARRAY['Kerala', 'Goa']`, ''));
assert.deepEqual(await root(`SELECT state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled FROM public.ride_regions WHERE state IN ('kerala', 'goa') ORDER BY state`),
  ['goa', 'kerala'].map((state) => ({ state, is_enabled: true, motorcycle_enabled: true, scooter_enabled: false, car_enabled: true })));
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action = 'SET_REGION' AND target IN ('kerala', 'goa')`))[0].c, 2);
ok('many states change together or not at all, each with its own audit entry');

// --- Payment before the ride: chosen by a Super Admin, fixed for a booking when it is made
const timing = (who, value, note = 'Decided by the owner') => call(who, 'public.set_ride_payment_timing($1, $2)', [value, note]);
const priced = async (hours) => { const r = await draft(hours); await share(r, 10000); await publish(r); return r; };
await root(`UPDATE public.ride_vehicles SET vehicle_type = 'sedan', registered_seating_capacity = 5 WHERE id = $1`, [car]);
const laterRide = await priced(400);
const payLater = (await book(ANITA, laterRide)).booking_id;
await fails(timing(DRIVER, 'before'), /FORBIDDEN_ROLE/);
await fails(timing(ADMIN, 'whenever'), /VALIDATION_ERROR/);
await fails(timing(ANITA, 'before', ''), /FORBIDDEN_ROLE/); // no reason needed, but the right person
await timing(ADMIN, 'before');
const nowRide = await priced(430);
const payFirst = (await book(BALA, nowRide)).booking_id;
assert.deepEqual([(await seen(ANITA, payLater)).timing, (await seen(BALA, payFirst)).timing], ['after', 'before']);
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [nowRide]);
await fails(call(BALA, `public.issue_ride_start_code('${payFirst}')`), /PAYMENT_REQUIRED/);
const first = await pay(BALA, payFirst, 'FIRST');
await first.capture();
assert.equal((await state(payFirst)).state, 'paid');
assert.match((await call(BALA, `public.issue_ride_start_code('${payFirst}')`)).code, /^\d{6}$/);
await call(DRIVER, `public.cancel_ride_booking('${payFirst}', 'Vehicle problem')`);
assert.equal((await state(payFirst)).state, 'refund_due');
await fails(service(`public.reserve_ride_payment('${ANITA}', '${payLater}')`), /after the ride is completed/);
ok('paying before the ride works too: no start code without payment, and a cancellation is refunded in full');

// --- Payments off: nothing new, but refunds, payouts and money on its way are still recorded
await timing(ADMIN, 'after');
const lastRide = await priced(460);
const last = (await book(BALA, lastRide)).booking_id;
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [lastRide]);
await travel(BALA, last);
const onItsWay = await pay(BALA, last, 'WAY');
await flag('payments_enabled', false);
await fails(service(`public.reserve_ride_payment('${BALA}', '${last}')`), /FEATURE_DISABLED/);
await onItsWay.capture();
const owedToDriver = await state(last);
assert.equal(owedToDriver.state, 'payout_due');
await call(ADMIN, `public.mark_ride_payout_done('${owedToDriver.id}', 'UTR55667788', 10000, '${refOf('dev.kumar@okbank')}')`);
assert.ok((await root(`SELECT body FROM public.ride_notifications WHERE user_id = $1 AND event_type = 'PAYOUT_SENT'`, [DRIVER])).some((m) => m.body.includes('UTR55667788')), 'the driver is told');
await service(`public.record_ride_refund('pay_FIRST', ${first.amount_paise})`);
assert.equal((await state(payFirst)).state, 'refunded');
ok('with payments off, money on its way, payouts with UTR and refunds are still recorded');

// --- Switches for kinds of vehicles, publishing and requests
await flag('payments_enabled', true);
const carRide = await draft(500);
await flag('car_pooling_enabled', false);
await fails(publish(carRide), /VEHICLE_TYPE_CLOSED/);
await fails(book(BALA, laterRide), /VEHICLE_TYPE_CLOSED/);
const [{ departure_at: leaves }] = await root('SELECT departure_at FROM public.rides WHERE id = $1', [laterRide]);
const near = async () => (await as(BALA, 'SELECT public.get_matching_rides($1, $2, $3, $4, $5, 1) AS r', [...VJA, ...HYD, leaves])).map((x) => x.r.ride_id);
assert.deepEqual(await near(), []);
assert.equal((await root('SELECT status FROM public.ride_bookings WHERE id = $1', [payLater]))[0].status, 'CONFIRMED', 'booked rides go on');
await flag('car_pooling_enabled', true);
assert.deepEqual(await near(), [laterRide]);
await flag('ride_publishing_enabled', false);
await fails(publish(carRide), /PUBLISHING_PAUSED/);
await flag('ride_publishing_enabled', true);
await flag('public_rides_enabled', false);
await fails(publish(carRide), /FORBIDDEN|FEATURE_DISABLED/); // a draft from before is no way around the switch
await flag('public_rides_enabled', true);
await publish(carRide);
for (const f of ['bike_pooling_enabled', 'scooty_pooling_enabled']) { await flag(f, false); await flag(f, true); }
const wish = () => call(BALA, `public.create_passenger_ride_request('House', 'Street', $1, $2, 'Office', 'Road', $3, $4, now() + interval '500 hours', 1)`, [...VJA, ...HYD]);
const { request_id: asked } = await wish();
await flag('passenger_requests_enabled', false);
await fails(wish(), /REQUESTS_PAUSED/);
await fails(call(DRIVER, 'public.invite_ride_request($1, $2)', [carRide, asked]), /REQUESTS_PAUSED/);
await flag('passenger_requests_enabled', true);
await call(DRIVER, 'public.invite_ride_request($1, $2)', [carRide, asked]);
await flag('maintenance_mode', true);
await fails(wish(), /FEATURE_DISABLED/);
await flag('maintenance_mode', false);
ok('cars, publishing, requests and maintenance are switched in the database, and booked rides go on');

// --- Only a Super Admin changes settings; every change keeps the old value
await root('UPDATE public.ride_reviewers SET is_super_admin = false WHERE user_id = $1', [ADMIN]);
for (const change of [flag('chat_enabled', true), timing(ADMIN, 'before'), call(ADMIN, `public.set_ride_fraud_maximum(50000, 'Decided by the owner')`), call(ADMIN, `public.set_ride_platform_fee(20, 8, 200, 'Decided by the owner')`),
  call(ADMIN, `public.set_ride_contribution_rates(800, 250, 'Decided by the owner')`), call(ADMIN, regions(`ARRAY['Kerala']`)), call(ADMIN, `public.set_ride_compliance_item('payment_provider', false, NULL, 'Not a Super Admin any more')`)]) await fails(change, /Only a Super Admin/);
assert.equal((await call(ADMIN, 'public.get_ride_admin_overview()')).is_super_admin, false);
assert.ok(Array.isArray((await as(ADMIN, 'SELECT public.get_ride_admin_payments() AS r'))), 'a reviewer still works on payments');
await root('UPDATE public.ride_reviewers SET is_super_admin = true WHERE user_id = $1', [ADMIN]);
const [change] = await root(`SELECT details FROM public.ride_admin_audit WHERE action = 'SET_PAYMENT_TIMING' ORDER BY created_at LIMIT 1`);
assert.deepEqual([change.details.from, change.details.to, change.details.note], ['after', 'before', 'Decided by the owner']);
ok('only a Super Admin changes settings, and the audit log keeps the old and the new value');

// --- Sandbox: a complete payment without approvals, only between testers
const tester = (who, email, on) => call(who, 'public.set_ride_payment_tester($1, $2)', [email, on]);
await fails(tester(DRIVER, `${DRIVER}@example.com`, true), /FORBIDDEN/);
await fails(tester(ADMIN, 'nobody@example.com', true), /NOT_FOUND/);
await fails(tester(ADMIN, `${ADMIN}@example.com`, true), /NOT_FOUND/); // not a RideMate member
await fails(mode('sometimes'), /VALIDATION_ERROR/);
await mode('test', ''); await mode('live', '');
assert.deepEqual((await root(`SELECT details->>'from' a, details->>'to' b, details->>'note' n, actor_id FROM public.ride_admin_audit WHERE action = 'SET_PAYMENT_MODE' AND details->>'note' = 'No reason given' AND details->>'to' = 'live'`))[0], { a: 'test', b: 'live', n: 'No reason given', actor_id: ADMIN });
const realRide = await priced(560);
await root(`UPDATE public.ride_compliance_items SET status = 'open', reference = NULL WHERE needed_for <> '{}'`);
await mode('test');
await flag('payments_enabled', false); await flag('payments_enabled', true); // no approval is asked for in Sandbox
await fails(mode('live'), /COMPLIANCE_REQUIRED: Live payments need this on record first: State licence or written legal opinion, Payment provider approval$/);
assert.equal((await as(DRIVER, 'SELECT public.can_ask_ride_contribution() AS r'))[0].r, false);
await fails(book(BALA, realRide), /FEATURE_DISABLED/); // a live price is not payable in Sandbox
const testRide = await draft(590);
await fails(share(testRide, 10000), /TEST_RIDE/);
for (const u of [DRIVER, ANITA]) await tester(ADMIN, ` ${u.toUpperCase()}@example.com `, true);
assert.deepEqual((await call(ADMIN, 'public.get_ride_payment_testers()')).map((t) => t.user_id), [DRIVER, ANITA]);
await fails(call(ANITA, 'public.get_ride_payment_testers()'), /FORBIDDEN/);
await fails(as(ANITA, 'SELECT * FROM public.ride_payment_testers'), /permission denied/);
assert.equal((await as(DRIVER, 'SELECT public.can_ask_ride_contribution() AS r'))[0].r, true);
await share(testRide, 10000); await publish(testRide);
const [{ departure_at: testLeaves }] = await root('SELECT departure_at FROM public.rides WHERE id = $1', [testRide]);
const finds = async (who) => (await as(who, 'SELECT public.get_matching_rides($1, $2, $3, $4, $5, 1) AS r', [...VJA, ...HYD, testLeaves])).map((x) => x.r.ride_id);
assert.deepEqual([await finds(BALA), await finds(ANITA)], [[], [testRide]]);
await fails(book(BALA, testRide), /TEST_RIDE/);
const trial = (await book(ANITA, testRide)).booking_id;
assert.equal((await seen(ANITA, trial)).test, true);
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [testRide]);
await travel(ANITA, trial);
const trialPay = await pay(ANITA, trial, 'TRIAL');
await trialPay.capture();
const trialRow = await state(trial);
assert.deepEqual([trialRow.mode, trialRow.state], ['test', 'payout_due']);
assert.equal((await as(ADMIN, `SELECT public.get_ride_admin_payments('payout_due') AS r`)).find((x) => x.r.id === trialRow.id).r.test, true);
await call(ADMIN, `public.mark_ride_payout_done('${trialRow.id}', 'SANDBOX0001', 10000, '${refOf('dev.kumar@okbank')}')`);
assert.equal((await state(trial)).state, 'payout_done');
assert.deepEqual((await root('SELECT status FROM public.ride_compliance_items WHERE needed_for <> $1', [[]])).map((i) => i.status), ['open', 'open'], 'nothing records an approval by itself');
await tester(ADMIN, `${ANITA}@example.com`, false);
assert.deepEqual(await finds(ANITA), []);
ok('Sandbox runs the whole payment without approvals, only between testers, and never mixes with live rides');

// --- Live needs both documents, and stops when one is taken back
for (const key of ['aggregator_position', 'payment_provider']) await call(ADMIN, `public.set_ride_compliance_item('${key}', true, 'Test letter', 'Only for this private test, not real')`);
await mode('live');
const ended = await call(ADMIN, `public.set_ride_compliance_item('payment_provider', false, NULL, 'The provider has taken it back')`);
assert.deepEqual(ended.switched_off, ['payments_enabled']);
assert.deepEqual((await root('SELECT payments_enabled, payment_mode FROM public.ride_feature_flags'))[0], { payments_enabled: false, payment_mode: 'test' });
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action = 'SET_PAYMENT_MODE'`))[0].c, 6);
ok('live payments need both documents, and taking one back stops them');

await db.close();
console.log('ALL RIDEMATE PAYMENT TESTS PASSED');
