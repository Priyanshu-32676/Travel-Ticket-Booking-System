// RideMate contributions: limit, payment, refund and payout rules, with every migration applied.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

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
await root('INSERT INTO public.ride_reviewers (user_id) VALUES ($1)', [ADMIN]);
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
ok('contributions are off until a reviewer switches them on');

// --- The limit
await fails(share(ride, 10000), /PAYOUT_REQUIRED/);
await fails(call(DRIVER, `public.save_ride_payout_account('Dev', 'not-a-upi')`), /VALIDATION_ERROR/);
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', 'dev.kumar@okbank')`);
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
assert.deepEqual(await call(ANITA, `public.get_ride_contributions(ARRAY['${ride}']::uuid[])`), { [ride]: { share_paise: cap, fee_paise: Math.ceil(cap * 0.2), transaction_paise: 200 } });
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
await fails(call(ANITA, `public.issue_ride_start_code('${a}')`), /PAYMENT_REQUIRED/);
await fails(call(ANITA, `public.reserve_ride_payment('${ANITA}', '${a}')`), /permission denied/);
await fails(call(ANITA, `public.record_ride_payment('order_1', 'pay_1', 100, 'INR', 'upi', now())`), /permission denied/);
await fails(as(ANITA, 'SELECT * FROM public.ride_payments'), /permission denied/);
await fails(service(`public.reserve_ride_payment('${BALA}', '${a}')`), /NOT_FOUND/);

async function pay(who, booking, tag) {
  const o = await service(`public.reserve_ride_payment('${who}', '${booking}')`);
  await root(`UPDATE public.ride_payments SET gateway_order_id = 'order_${tag}', state = 'ready' WHERE id = $1`, [o.id]);
  return { ...o, capture: (amount = o.amount_paise, p = `pay_${tag}`) => service(`public.record_ride_payment('order_${tag}', '${p}', ${amount}, 'INR', 'upi', now())`) };
}
const pa = await pay(ANITA, a, 'A');
assert.equal(pa.fresh, true);
assert.equal(pa.amount_paise, cap + fee, 'one payment for the share and the fee');
assert.equal((await service(`public.reserve_ride_payment('${ANITA}', '${a}')`)).fresh, false);
await fails(pa.capture(100), /PAYMENT_MISMATCH/);
await pa.capture();
await pa.capture();
await fails(pa.capture(pa.amount_paise, 'pay_OTHER'), /PAYMENT_MISMATCH/);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${a}')`), /ALREADY_PAID/);
assert.equal((await seen(DRIVER, a)).state, 'paid');
ok('only the passenger can pay, once, and only the exact amount is accepted');

// --- Ride finished: driver payout
const { code } = await call(ANITA, `public.issue_ride_start_code('${a}')`);
await call(DRIVER, `public.advance_ride_booking('${a}', 'DRIVER_ARRIVED')`);
await call(DRIVER, `public.verify_ride_start_code('${a}', '${code}')`);
await call(DRIVER, `public.advance_ride_booking('${a}', 'COMPLETED')`);
const due = await state(a);
assert.equal(due.state, 'payout_due');
await fails(call(DRIVER, 'public.get_ride_admin_payments()'), /FORBIDDEN_ROLE/);
const [row] = (await as(ADMIN, 'SELECT public.get_ride_admin_payments() AS r')).map((x) => x.r);
assert.deepEqual([row.amount_paise, row.fee_paise, row.payable_paise, row.payout_upi], [cap + fee, fee, cap, 'dev.kumar@okbank']);
const done = (who, utr, paise = cap) => call(who, `public.mark_ride_payout_done('${due.id}', '${utr}', ${paise}, 'dev.kumar@okbank')`);
await fails(done(DRIVER, '412345678901'), /FORBIDDEN_ROLE/);
await fails(done(ADMIN, 'x'), /UTR/);
await fails(done(ADMIN, '412345678901', cap - 100), /PAYMENT_CHANGED/);
await fails(done(ADMIN, '412345678901', cap + fee), /PAYMENT_CHANGED/);
await done(ADMIN, '412345678901');
await fails(done(ADMIN, '412345678902'), /INVALID_STATUS/);
assert.equal((await seen(DRIVER, a)).payout_utr, '412345678901');
assert.equal((await seen(ANITA, a)).payout_utr, null);
ok('a completed ride becomes one payout, recorded by a reviewer with a UTR');

// --- Cancelled after paying, and cancelled while paying
const pb = await pay(BALA, b, 'B');
await pb.capture();
await call(DRIVER, `public.cancel_ride_booking('${b}', 'Vehicle problem')`);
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
const late = (await book(ANITA, ride2)).booking_id;
const pl = await pay(ANITA, late, 'L');
await call(ANITA, `public.cancel_ride_booking('${late}', 'Plans changed')`);
await fails(service(`public.reserve_ride_payment('${ANITA}', '${late}')`), /INVALID_STATUS/);
await pl.capture();
assert.equal((await state(late)).state, 'refund_due');
ok('a cancelled booking always ends in a refund, even when the payment arrives late');

// --- No-show is decided by a reviewer
const ns = (await book(BALA, ride2)).booking_id;
await (await pay(BALA, ns, 'N')).capture();
await root(`UPDATE public.rides SET departure_at = now() - interval '1 hour' WHERE id = $1`, [ride2]);
await call(DRIVER, `public.advance_ride_booking('${ns}', 'DRIVER_ARRIVED')`);
await root(`UPDATE public.ride_bookings SET arrived_at = now() - interval '1 hour' WHERE id = $1`, [ns]);
await call(DRIVER, `public.advance_ride_booking('${ns}', 'NO_SHOW')`);
const hold = await state(ns);
assert.equal(hold.state, 'on_hold');
await fails(call(ADMIN, `public.resolve_ride_payment('${hold.id}', 'refunded', 'Driver was late')`), /INVALID_STATUS/);
await call(ADMIN, `public.resolve_ride_payment('${hold.id}', 'refund_due', 'Driver was late')`);
assert.equal((await state(ns)).state, 'refund_due');
ok('a no-show waits for a reviewer');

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
assert.ok((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action IN ('RECORD_PAYOUT', 'RESOLVE_PAYMENT', 'SET_RATES')`))[0].c === 3);
ok('money decisions are written to the audit log');

await flag('payments_enabled', true);
const old = await draft(300);
await share(old, 50000);
await publish(old);
await call(ADMIN, `public.set_ride_contribution_rates(100, 50, 'Lowered for this test')`);
await call(DRIVER, `public.update_ride('${old}', NULL, 2)`);
await fails(call(DRIVER, `public.update_ride('${old}', NULL, 3)`), /CONTRIBUTION_TOO_HIGH/);
ok('lowering the limit later does not lock the driver out of a published ride');

// --- Platform fee: only reviewers change it, published rides keep theirs, two-wheelers have their own rate
await fails(call(DRIVER, `public.set_ride_platform_fee(10, 5, 100, 'Trying it out')`), /FORBIDDEN_ROLE/);
await fails(call(ADMIN, `public.set_ride_platform_fee(31, 5, 100, 'Too much for this')`), /0 to 30 percent/);
await fails(call(ADMIN, `public.set_ride_platform_fee(10, 5, 100, 'short')`), /VALIDATION_ERROR/);
await call(ADMIN, `public.set_ride_platform_fee(10, 5.5, 100, 'Checked with the owner')`);
const kept = (await call(ANITA, `public.get_ride_contributions(ARRAY['${old}']::uuid[])`))[old];
assert.deepEqual([kept.fee_paise, kept.transaction_paise], [10000, 200]);
await call(ADMIN, `public.set_ride_contribution_rates(800, 250, 'Back to the start')`);
const next = await draft(350);
await share(next, 10000);
await publish(next);
assert.deepEqual((await call(ANITA, `public.get_ride_contributions(ARRAY['${next}']::uuid[])`))[next], { share_paise: 10000, fee_paise: 1000, transaction_paise: 100 });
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
await fails(call(ADMIN, regions(`ARRAY['Kerala', 'Goa']`, 'short')), /VALIDATION_ERROR/);
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_regions WHERE state IN ('kerala', 'goa')`))[0].c, 0);
await call(ADMIN, regions(`ARRAY['Kerala', 'Goa']`));
assert.deepEqual(await root(`SELECT state, is_enabled, motorcycle_enabled, scooter_enabled, car_enabled FROM public.ride_regions WHERE state IN ('kerala', 'goa') ORDER BY state`),
  ['goa', 'kerala'].map((state) => ({ state, is_enabled: true, motorcycle_enabled: true, scooter_enabled: false, car_enabled: true })));
assert.equal((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action = 'SET_REGION' AND target IN ('kerala', 'goa')`))[0].c, 2);
ok('many states change together or not at all, each with its own audit entry');

await db.close();
console.log('ALL RIDEMATE PAYMENT TESTS PASSED');
