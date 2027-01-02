// RideMate automatic fare: cost from distance, mileage and fuel price, the range for the driver, and the final share by who travelled.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { UPI_ARGS, refOf, BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, CHARU, ADMIN] = [1, 2, 3, 4, 5].map(id);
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

for (const u of [DRIVER, ANITA, BALA, CHARU, ADMIN]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9999999999') ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone`, [u]);
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);
const flag = (f, on) => call(ADMIN, `public.set_ride_feature_flag('${f}', ${on}, 'Approved for this test')`);
for (const f of ['membership_enabled', 'vehicle_registration_enabled', 'public_rides_enabled', 'bookings_enabled']) await flag(f, true);
for (const u of [DRIVER, ANITA, BALA, CHARU]) {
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

const mode = (value) => call(ADMIN, 'public.set_ride_payment_mode($1, NULL)', [value]);
const fuel = (prices, who = ADMIN) => call(who, 'public.set_ride_fuel_prices($1, NULL)', [prices]);
const mileage = (vehicle, km, who = DRIVER) => call(who, 'public.set_ride_vehicle_mileage($1, $2)', [vehicle, km]);
const preview = (vehicle, metres, occupants, seats, states = []) => call(DRIVER, 'public.preview_ride_fare($1, $2, $3, $4, $5)', [vehicle, metres, occupants, seats, states]);
await root(`UPDATE public.ride_compliance_items SET status = 'documented', reference = 'Private test only' WHERE needed_for <> '{}'`);
await flag('payments_enabled', true); await mode('live');
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);

// --- The cost
const before = await preview(car, 90000, 1, 3);
assert.deepEqual([before.basis, before.cost_paise, before.price_paise], ['rate', 72000, null]); // no price invented: the limit per km counts
await fails(fuel({ petrol: 10000 }, DRIVER), /FORBIDDEN_ROLE/);
for (const bad of [{ petrol: 5 }, { water: 5000 }, { petrol: 10000.5 }, {}, { electric: 50000 }]) await fails(fuel(bad), /VALIDATION_ERROR/);
const prices = await fuel({ petrol: 10000, diesel: 9000, cng: 8000, electric: 1000 });
assert.ok(Date.parse(prices.petrol.at) > Date.now() - 60000, 'every price has its date');
assert.equal((await preview(car, 90000, 1, 3)).needs_mileage, true);
await fails(share(await draft(5), 30000), /MILEAGE_REQUIRED/);
for (const km of [2, 90, null]) await fails(mileage(car, km), /VALIDATION_ERROR/); // a false mileage would raise the price
await fails(mileage(car, 15, ANITA), /NOT_FOUND/);
await mileage(car, 15);
const f = await preview(car, 90000, 1, 3); // 90 km / 15 km per litre x ₹100 = ₹600; four people: ₹150
assert.deepEqual([f.basis, f.cost_paise, f.average_paise, f.min_paise, f.max_paise], ['fuel', 60000, 15000, 12800, 17200]);
assert.deepEqual([f.fee_percent, f.transaction_paise, f.tax_percent, f.energy, f.mileage], [20, 200, 0, 'petrol', 15]);
assert.equal(await call(ANITA, 'public.preview_ride_fare($1, 90000, 1, 3)', [car]), null, 'only for your own vehicle');
await mileage(car, 8); // ₹1,125 of petrol is more than ₹8 per km allows
assert.deepEqual([(await preview(car, 90000, 1, 3)).basis, (await preview(car, 90000, 1, 3)).cost_paise], ['limit', 72000]);
await mileage(car, 15);
const two = await preview(car, 90000, 1, 1);
assert.deepEqual([two.average_paise, two.max_paise], [30000, 30000], 'with one passenger the driver still pays half');
const own = async (type, fuelType, plate, km) => {
  const { vehicle_id: v } = await call(DRIVER, 'public.register_ride_vehicle($1, $2, $3, $4, $5, $6, $7, $8)', [type, 'Maker', 'Model', plate, 'Black', fuelType, /cycle|scooter/.test(type) ? 2 : 5, { mileage: km }]);
  return preview(v, 100000, 1, 1);
};
const kinds = [await own('motorcycle', 'Petrol', 'AP39CD1001', 50), await own('scooter', 'Petrol', 'AP39CD1002', 50), await own('sedan', 'Diesel', 'AP39CD1003', 20), await own('hatchback', 'CNG', 'AP39CD1004', 25), await own('electric_car', 'Electric', 'AP39CD1005', 8), await own('electric_scooter', 'Electric', 'AP39CD1006', 40)];
assert.deepEqual(kinds.map((k) => [k.energy, k.cost_paise, k.fee_percent]), [['petrol', 20000, 8], ['petrol', 20000, 8], ['diesel', 45000, 20], ['cng', 32000, 20], ['electric', 12500, 20], ['electric', 2500, 8]]);
await fails(own('sedan', 'Petrol', 'AP39CD1007', 3), /between 6 and 40/);
await call(ADMIN, `public.set_ride_platform_fee(20, 8, 200, NULL, 9)`);
assert.deepEqual([(await own('scooter', 'Petrol', 'AP39CD1008', 50)).fee_percent, (await own('motorcycle', 'Petrol', 'AP39CD1009', 50)).fee_percent], [9, 8]);
await call(ADMIN, `public.set_ride_platform_fee(20, 8, 200, NULL)`); // an old page that does not know scooties changes nothing there
assert.equal((await root('SELECT scooter_fee_percent::float8 p FROM public.ride_feature_flags'))[0].p, 9);
ok('cost = distance / mileage x price for petrol, diesel, CNG and electric, never above the limit per km, and no price is invented');

// --- The range for the driver
const exact = async (hours, cost, seats = 3) => { const r = await draft(hours, seats); await root('UPDATE public.rides SET route_distance_meters = $2 WHERE id = $1', [r, Math.round((cost / 10000) * 15 * 1000)]); return r; };
const main = await exact(20, 90000);
for (const [p, re] of [[25900, /at most ₹258/], [19100, /at least ₹192/]]) await fails(share(main, p), re);
await share(main, 25800);
await publish(main);
const { fare: kept } = (await root('SELECT fare FROM public.rides WHERE id = $1', [main]))[0];
assert.deepEqual([kept.cost_paise, kept.average_paise, kept.mileage, kept.price_paise], [90000, 22500, 15, 10000], 'the calculation is stored with the ride');
await fuel({ petrol: 20000 });
assert.equal((await call(ANITA, `public.get_ride_contributions(ARRAY['${main}']::uuid[])`))[main].fare.cost_paise, 90000, 'a new price does not touch a published ride');
await fuel({ petrol: 10000 });
for (const bad of [[101, 0], [0, 51], [null, 5]]) await fails(call(ADMIN, 'public.set_ride_fare_rules((SELECT mileage_limits FROM public.ride_feature_flags), $1, $2, NULL)', bad), /VALIDATION_ERROR/);
await fails(call(ADMIN, `public.set_ride_fare_rules('{"car": [10, 5]}', 15, 15, NULL)`), /VALIDATION_ERROR/);
ok('the driver chooses only near the average, and the calculation is kept');

// --- Who travels decides the final share, and it only goes down
const travel = async (who, booking, arrive = true) => {
  const { code } = await call(who, `public.issue_ride_start_code('${booking}')`);
  await call(DRIVER, `public.advance_ride_booking('${booking}', 'DRIVER_ARRIVED')`);
  await call(DRIVER, `public.verify_ride_start_code('${booking}', '${code}')`);
  if (arrive) await call(DRIVER, `public.advance_ride_booking('${booking}', 'COMPLETED')`);
};
const soon = (r) => root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [r]);
const row = async (b) => (await root('SELECT * FROM public.ride_bookings WHERE id = $1', [b]))[0];
const a = (await book(ANITA, main)).booking_id;
assert.deepEqual([(await seen(ANITA, a)).share_now_paise, (await seen(ANITA, a)).agreed_paise], [25800, 25800]); // alone it would be ₹450, but ₹258 was agreed
const b = (await book(BALA, main)).booking_id;
const c = (await book(CHARU, main)).booking_id;
assert.equal((await seen(ANITA, a)).share_now_paise, 22500, 'with three passengers everyone pays a quarter');
await soon(main);
for (const [who, x] of [[ANITA, a], [BALA, b], [CHARU, c]]) await travel(who, x, false);
for (const x of [a, b, c]) await call(DRIVER, `public.advance_ride_booking('${x}', 'COMPLETED')`);
const ended = await Promise.all([a, b, c].map(row));
assert.deepEqual(ended.map((x) => [x.contribution_paise, x.platform_fee_paise, x.transaction_fee_paise]), Array(3).fill([22500, 4500, 200]));
assert.deepEqual([ended[0].fare.agreed_paise, ended[0].fare.final_paise, ended[0].fare.agreed_total_paise], [25800, 22500, 31160]);
assert.ok(ended.reduce((s, x) => s + x.contribution_paise, 0) <= 90000 * 0.75, 'the driver pays the own quarter');
const [told] = await root(`SELECT body FROM public.ride_notifications WHERE dedupe_key = 'pay:' || $1::text`, [a]);
assert.ok(told.body.includes('₹272'), told.body); // the final total, not the agreed one
ok('₹900 with three passengers: ₹225 each, although ₹258 was agreed');

const pair = await exact(40, 90000, 2); // average ₹300, at most ₹345
await share(pair, 34500); await publish(pair);
const p1 = (await book(ANITA, pair)).booking_id, p2 = (await book(BALA, pair)).booking_id;
assert.equal((await seen(ANITA, p1)).share_now_paise, 30000);
await call(BALA, `public.cancel_ride_booking('${p2}', 'Plans changed')`);
assert.equal((await seen(ANITA, p1)).share_now_paise, 34500);
await soon(pair); await travel(ANITA, p1);
assert.equal((await row(p1)).contribution_paise, 34500, 'a cancellation never raises the agreed amount of ₹345 to ₹450: the driver pays the rest');
assert.equal((await row(p2)).contribution_paise, 34500);
assert.equal((await call(BALA, `public.get_ride_booking_payment('${p2}')`)).share_now_paise, null);
ok('when somebody cancels, nobody pays more than they agreed to');

const older = await exact(50, 90000); // published before this calculation existed
await share(older, 22500); await publish(older);
await root('UPDATE public.rides SET fare = NULL WHERE id = $1', [older]);
const o1 = (await book(CHARU, older)).booking_id;
assert.equal((await seen(CHARU, o1)).share_now_paise, 22500);
await soon(older); await travel(CHARU, o1);
assert.equal((await row(o1)).contribution_paise, 22500, 'an older ride keeps the agreed amount');

// --- Parts of the route
const half = await exact(60, 120000);
await share(half, 34500); await publish(half); // average ₹300
const whole = (await book(ANITA, half)).booking_id, tail = (await book(BALA, half, MID, HYD)).booking_id;
const [{ from_fraction: from }] = await root('SELECT from_fraction FROM public.ride_bookings WHERE id = $1', [tail]);
await soon(half);
await travel(ANITA, whole, false); await travel(BALA, tail, false);
for (const x of [whole, tail]) await call(DRIVER, `public.advance_ride_booking('${x}', 'COMPLETED')`);
const [w, t] = [await row(whole), await row(tail)];
const rupee = (x) => Math.floor(x / 100 + 1e-9) * 100;
assert.equal(w.fare.shared_paise, rupee(120000 * (from / 2 + (1 - from) / 3)), 'alone with the driver first, then three people');
assert.equal(t.fare.shared_paise, rupee((120000 * (1 - from)) / 3));
assert.equal(w.contribution_paise, 34500);
assert.ok(t.contribution_paise <= rupee(34500 * (1 - from)));
assert.ok(w.contribution_paise + t.contribution_paise < 120000 * (from / 2 + ((1 - from) * 2) / 3), 'no part of the cost is collected twice');
ok('each part of the route is divided by the people who travel on it');

// --- Tax, dispute, Razorpay charge, books, no second payout
await call(ADMIN, `public.set_ride_platform_fee(20, 8, 200, NULL, 8, 18)`);
const taxed = await exact(80, 90000);
await share(taxed, 22500); await publish(taxed);
const x = (await book(CHARU, taxed)).booking_id;
await call(ADMIN, `public.set_ride_platform_fee(50, 50, 900, NULL, 50, 0)`);
await soon(taxed); await travel(CHARU, x);
const bill = await seen(CHARU, x);
assert.deepEqual([bill.share_paise, bill.platform_fee_paise, bill.transaction_fee_paise, bill.tax_paise, bill.amount_paise, bill.final], [22500, 4500, 200, 846, 28046, true], 'the fees of the day of publishing');
await call(CHARU, `public.open_ride_dispute('${x}', 'We stopped halfway and I took a bus')`);
assert.equal((await seen(CHARU, x)).disputed, true);
await fails(service(`public.reserve_ride_payment('${CHARU}', '${x}')`), /DISPUTED/);
const [{ id: report }] = await root('SELECT id FROM public.ride_safety_reports WHERE booking_id = $1', [x]);
await call(ADMIN, `public.resolve_ride_dispute('${report}', 'COMPLETED', 'The ride did take place')`);
const order = await service(`public.reserve_ride_payment('${CHARU}', '${x}')`);
assert.equal(order.amount_paise, 28046);
await root(`UPDATE public.ride_payments SET gateway_order_id = 'order_X', state = 'ready' WHERE id = $1`, [order.id]);
const paid = (extra = '') => service(`public.record_ride_payment('order_X', 'pay_X', 28046, 'INR', 'upi', now()${extra})`);
await paid(); await paid(', 662'); await paid(); // an old server that does not know the charge does not erase it
const books = () => call(ADMIN, `public.get_ride_accounts(current_date - 1, current_date + 1)`);
assert.deepEqual(await books(), { payments: 1, collected: 28046, refunded: 0, drivers_paid: 0, drivers_due: 22500, undecided: 0, percent_fee: 4500, fixed_fee: 200, tax: 846, gateway: 662, gateway_unknown: 0, fraud_assistance: 0, net: 4038 });
await call(CHARU, `public.open_ride_dispute('${x}', 'I was charged for the wrong seat')`);
const settle = (utr) => call(ADMIN, `public.mark_ride_payout_done('${order.id}', '${utr}', 22500, '${refOf('dev.kumar@okbank')}')`);
await fails(settle('412345678901'), /DISPUTED/);
const [{ id: again }] = await root(`SELECT id FROM public.ride_safety_reports WHERE booking_id = $1 AND status = 'OPEN'`, [x]);
await call(ADMIN, `public.resolve_ride_dispute('${again}', 'COMPLETED', 'One seat was booked and used')`);
await settle('412345678901');
await fails(settle('412345678902'), /INVALID_STATUS/);
const after = await books();
assert.deepEqual([after.drivers_paid, after.drivers_due, after.net], [22500, 0, 4038], 'the share of the driver is no revenue');
await fails(call(CHARU, 'public.get_ride_accounts(current_date, current_date)'), /FORBIDDEN_ROLE/);
ok('tax, disputes, the charge of Razorpay, the books and a single payout');

// --- What each person sees
const mine = async (who, role) => (await as(who, 'SELECT public.get_my_ride_payments($1) AS r', [role])).map((r) => r.r);
const charu = (await mine(CHARU, 'passenger')).find((r) => r.booking_id === x);
assert.deepEqual([charu.amount_paise, charu.state, charu.payment_id, charu.tax_paise], [28046, 'payout_done', 'pay_X', 846]);
const driver = await mine(DRIVER, 'driver');
assert.equal(driver.length, 8);
assert.ok(driver.every((r) => !('platform_fee_paise' in r) && !('payment_id' in r)), 'the driver sees no fees of the passenger');
assert.deepEqual(driver.filter((r) => r.payout_utr).map((r) => [r.payout_paise, r.payout_utr]), [[22500, '412345678901']]);
assert.deepEqual((await mine(ANITA, 'passenger')).map((r) => r.state), ['unpaid', 'unpaid', 'unpaid']);
assert.equal((await mine(ANITA, 'driver')).length, 0);
ok('passengers see what they owe, drivers what they get back');

// --- Reminders for completed rides that nobody paid
const remind = async () => (await root('SELECT private.remind_ride_payments() AS n'))[0].n;
const aged = (days) => root(`UPDATE public.ride_bookings SET completed_at = now() - $1::interval WHERE status = 'COMPLETED'`, [`${days} days 1 hour`]);
const unpaid = (await root(`SELECT count(*)::int n FROM public.ride_bookings b WHERE status = 'COMPLETED' AND NOT EXISTS (SELECT 1 FROM public.ride_payments p WHERE p.booking_id = b.id)`))[0].n;
assert.equal(await remind(), 0, 'not on the first day');
await aged(1);
assert.deepEqual([await remind(), await remind()], [unpaid, 0], 'once for each stage, and never for a paid ride');
await call(ANITA, `public.open_ride_dispute('${p1}', 'The driver did not take me to the end')`);
await aged(3);
assert.equal(await remind(), unpaid - 1, 'not while a booking is questioned');
await flag('payments_enabled', false); await aged(7);
assert.equal(await remind(), 0);
await flag('payments_enabled', true);
assert.equal(await remind(), unpaid - 1);
await aged(31);
assert.equal(await remind(), 0);
ok('unpaid rides are reminded after 1, 3 and 7 days');

// --- Another day, another fuel price
await fuel({ petrol: 11500 });
await call(DRIVER, `public.repeat_ride('${taxed}', ARRAY[now() + interval '200 hours'])`);
const [copy] = await root(`SELECT contribution_paise, fare FROM public.rides WHERE departure_at > now() + interval '199 hours'`);
assert.deepEqual([copy.contribution_paise, copy.fare.cost_paise], [22500, 103500]);
await fuel({ petrol: null });
assert.equal((await preview(car, 90000, 1, 3)).basis, 'rate');
assert.ok((await root(`SELECT count(*)::int c FROM public.ride_admin_audit WHERE action = 'SET_FUEL_PRICES'`))[0].c >= 5);
ok('a repeated ride uses the price of the day, and every price change is in the audit log');

await db.close();
