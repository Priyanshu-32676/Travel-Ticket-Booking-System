// Coupons, automatic offers, campaigns and the public texts: who may use what, what it costs, and what happens to it later.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [ANA, BEN, STAFF, BOSS, DRIVER] = [1, 2, 3, 4, 5].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await root(sql, params))[0] ?? {})[0];
async function call(user, expr, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(`SELECT ${expr} AS r`)).rows[0].r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = '';"); }
}
const ok = (m) => console.log(`PASS: ${m}`);
const j = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;
for (const [u, role] of [[ANA, 'customer'], [BEN, 'customer'], [STAFF, 'admin'], [BOSS, 'admin'], [DRIVER, 'customer']]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES ($1, $2, now(), now())', [u, `${u.slice(0, 3)}@example.com`]);
  await root("INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9000000000') ON CONFLICT (id) DO NOTHING", [u]);
  await root('INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role', [u, role]);
}
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, false), ($2, true)', [STAFF, BOSS]);
if (!await val('SELECT count(*)::int FROM public.agency_settings')) await db.exec("INSERT INTO public.agency_settings (agency_name, phone, email) VALUES ('Test', '1', 'a@example.com')");

const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
const base = { name: 'Test offer', kind: 'fixed', value_paise: 5000, services: ['Train', 'Flight', 'RideMate'], starts_at: day(-1), ends_at: day(5), is_active: true, max_uses_each: 9 };
const save = (c) => call(BOSS, `public.save_coupon(${j({ ...base, ...c })})`);
const people = [{ full_name: 'Ana Test', age: 30, gender: 'female', passenger_type: 'adult' }];
// A booking with a price that waits for the customer: fare 1,000 and fee 200 rupees unless told otherwise.
async function price(user, { type = 'Train', fare = 1000, fee = 200, to = 'Delhi' } = {}) {
  const { booking_id: b } = await call(user, `public.create_booking(p_travel_type => '${type}', p_source => 'Vijayawada', p_destination => '${to}', p_journey_date => '${day(20).slice(0, 10)}', p_passengers => ${j(people)})`);
  await call(STAFF, `public.start_booking_review('${b}')`);
  const { quotation_id: q } = await call(STAFF, `public.create_quotation(p_booking_id => '${b}', p_amount => ${fare}, p_service_charge => ${fee})`);
  await call(STAFF, `public.send_quotation('${q}')`);
  return { b, q };
}
const apply = (user, { b }, code) => call(user, `public.apply_coupon('${b}', '${code}')`);
const total = async ({ q }) => Number(await val('SELECT total_amount FROM public.quotations WHERE id = $1', [q]));
const use = ({ b }) => val('SELECT state FROM public.coupon_uses WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1', [b]);
const accept = (user, { q }) => call(user, `public.accept_quotation('${q}')`);
const order = (user, { b, q }) => val('SELECT public.reserve_razorpay_order($1, $2, $3)', [user, b, q]);
let n = 0;
async function capture(user, t) {
  const o = await order(user, t); n += 1;
  await root("UPDATE public.razorpay_orders SET gateway_order_id = $2, state = 'ready' WHERE id = $1", [o.id, `order_T${n}`]);
  await val('SELECT public.record_captured_razorpay_payment($1, $2, $3, $4, $5, now())', [`order_T${n}`, `pay_T${n}`, o.amount_paise, 'INR', 'upi']);
  return Number(o.amount_paise);
}

// 1. Who may do what
for (const who of [ANA, STAFF]) {
  await assert.rejects(call(who, `public.save_coupon(${j({ ...base, code: 'SAVE50' })})`), /FORBIDDEN/);
  await assert.rejects(call(who, `public.save_site_settings('{}'::jsonb)`), /FORBIDDEN/);
  await assert.rejects(call(who, `public.save_campaign(${j({ title: 'Test' })})`), /FORBIDDEN/);
}
await assert.rejects(call(ANA, 'public.get_coupons()'), /FORBIDDEN_ROLE/);
for (const t of ['coupons', 'coupon_uses', 'coupon_people', 'campaigns', 'site_settings']) for (const r of ['anon', 'authenticated']) await assert.rejects(call(ANA, `(SELECT count(*) FROM public.${t})`, r), /permission denied/);
await assert.rejects(call(ANA, `private.write_discount('${ANA}')`), /permission denied/);
ok('only a Super Admin makes coupons, campaigns and texts; nobody reads the tables');

// 2. Bad coupons
for (const [bad, why] of [[{ code: 'ab' }, /INVALID_COUPON/], [{ code: 'SAVE 50' }, /INVALID_COUPON/], [{ value_paise: 0 }, /INVALID_COUPON/], [{ kind: 'percent', percent: 120 }, /INVALID_COUPON/], [{ services: ['Bus'] }, /INVALID_COUPON/], [{ services: [] }, /INVALID_COUPON/],
  [{ ends_at: day(-2) }, /INVALID_COUPON/], [{ name: '<b>Hi</b>' }, /plain text/], [{ funding: 'budget' }, /needs a budget/], [{ funding: 'budget', budget_paise: 100000, kind: 'percent', percent: 10 }, /largest discount/]]) await assert.rejects(save({ code: 'SAVE50', ...bad }), why);
const { id: save50 } = await save({ code: 'save50' });
await assert.rejects(save({ code: 'SAVE50' }), /exists already/);
ok('a coupon with wrong amounts, dates, services or text is refused');

// 3. Using one
let t = await price(ANA);
assert.equal(await total(t), 1200);
await assert.rejects(apply(BEN, t, 'SAVE50'), /NOT_FOUND/);
assert.match((await apply(ANA, t, 'NOPE99')).error, /do not know/);
assert.deepEqual(await apply(ANA, t, ' save-50 '), { ok: true, code: 'SAVE50', discount_paise: 5000 });
assert.equal(await total(t), 1150);
await apply(ANA, t, 'SAVE50');
assert.equal(await total(t), 1150);
assert.equal((await call(ANA, `public.remove_coupon('${t.b}')`)).ok, true);
assert.equal(await total(t), 1200);
await apply(ANA, t, 'SAVE50');
await accept(ANA, t);
assert.equal(await capture(ANA, t), 115000);
assert.deepEqual([await use(t), Number(await val('SELECT amount FROM public.payments WHERE booking_id = $1', [t.b]))], ['used', 1150]);
assert.equal((await val("SELECT snapshot FROM public.payment_receipts r JOIN public.payments p ON p.id = r.payment_id WHERE p.booking_id = $1", [t.b])).discount, 50);
ok('a code lowers the price once, can be taken off again, and the paid amount and the receipt carry it');

// 4. The money of others is safe
await save({ code: 'HUGE', value_paise: 10000000 });
await save({ code: 'HALF', kind: 'percent', percent: 50, value_paise: null });
await save({ code: 'BUDGET', kind: 'percent', percent: 25, value_paise: null, max_discount_paise: 25000, funding: 'budget', budget_paise: 40000 });
t = await price(ANA);
await apply(ANA, t, 'HUGE'); assert.equal(await total(t), 1000);
await apply(ANA, t, 'HALF'); assert.equal(await total(t), 1100);
await apply(ANA, t, 'BUDGET'); assert.equal(await total(t), 950);
assert.equal(await val("SELECT over_fee_paise FROM public.coupon_uses WHERE booking_id = $1 AND state = 'held'", [t.b]), 5000);
const t2 = await price(BEN);
assert.match((await apply(BEN, t2, 'BUDGET')).error, /fully used/);
const free = await price(BEN, { fee: 0 });
assert.match((await apply(BEN, free, 'SAVE50')).error, /no service fee/);
assert.equal(await total(free), 1000);
ok('without a budget a coupon never goes below the ticket price; with one it stops when the budget is used up');

// 5. Time, pausing and limits
await call(BOSS, `public.set_coupon_active((SELECT id FROM (SELECT ('${save50}')::uuid AS id) x), false)`);
assert.match((await apply(BEN, t2, 'SAVE50')).error, /ended/);
await call(BOSS, `public.set_coupon_active('${save50}', true)`);
await apply(BEN, t2, 'SAVE50');
await accept(BEN, t2);
await call(BOSS, `public.set_coupon_active('${save50}', false)`);
await assert.rejects(order(BEN, t2), /COUPON_NOT_VALID/);
assert.equal(await val('SELECT count(*)::int FROM public.razorpay_orders WHERE booking_id = $1', [t2.b]), 0);
assert.equal((await call(BEN, `public.get_booking_offers('${t2.b}')`)).applied[0].ended, true);
await call(BEN, `public.remove_coupon('${t2.b}')`);
assert.equal(Number((await order(BEN, t2)).amount_paise), 120000);
assert.match((await apply(BEN, t2, 'HALF')).error, /already started/);
assert.match((await call(BEN, `public.remove_coupon('${t2.b}')`)).error, /already started/);
await save({ code: 'LATER', starts_at: day(1) }); await save({ code: 'BIGONLY', min_amount_paise: 500000 }); await save({ code: 'DELHI', route_to: 'delhi' });
await save({ code: 'FLYNOW', services: ['Flight'] }); await save({ code: 'ONCE', max_uses_each: 1, max_uses: 1 });
t = await price(BEN, { to: 'Chennai' });
for (const [code, why] of [['LATER', /not started/], ['BIGONLY', /5,?000 or more/], ['DELHI', /another route/], ['FLYNOW', /kind of booking/]]) assert.match((await apply(BEN, t, code)).error, why);
await apply(BEN, t, 'ONCE');
assert.match((await apply(ANA, await price(ANA), 'ONCE')).error, /fully used/);
await call(BEN, `public.reject_quotation('${t.q}', 'Too much')`);
assert.equal(await use(t), 'released');
t = await price(ANA);
assert.equal((await apply(ANA, t, 'ONCE')).ok, true);
await call(STAFF, `public.revise_quotation('${t.q}', 'New fare')`);
assert.equal(await use(t), 'released');
ok('start, end, pause, smallest amount, route, service and the limits hold; a price that is gone gives the coupon back');

// 6. For whom
await save({ code: 'FIRST', audience: 'first_booking' }); await save({ code: 'NEWBIE', audience: 'new' }); await save({ code: 'LOYAL', audience: 'existing' }); await save({ code: 'STUDENT', audience: 'student' });
const picked = await save({ code: 'FORBEN', audience: 'selected', people: ['222@EXAMPLE.com', 'nobody@example.com'] });
assert.deepEqual(picked.unknown, ['nobody@example.com']);
const [ta, tb] = [await price(ANA), await price(BEN)];
assert.match((await apply(ANA, ta, 'FIRST')).error, /first booking/); assert.equal((await apply(BEN, tb, 'FIRST')).ok, true);
assert.match((await apply(BEN, tb, 'LOYAL')).error, /before/); assert.equal((await apply(ANA, ta, 'LOYAL')).ok, true);
assert.match((await apply(BEN, tb, 'STUDENT')).error, /students/);
assert.match((await apply(ANA, ta, 'FORBEN')).error, /not for your account/); assert.equal((await apply(BEN, tb, 'FORBEN')).ok, true);
await root("UPDATE auth.users SET created_at = now() - interval '40 days' WHERE id = $1", [BEN]);
assert.match((await apply(BEN, tb, 'NEWBIE')).error, /30 days/);
const codes = async (u, role) => (await call(u, 'public.get_offers()', role)).map((o) => o.code);
assert.ok((await codes(BEN)).includes('FORBEN')); assert.ok(!(await codes(ANA)).includes('FORBEN')); assert.ok(!(await codes('', 'anon')).includes('FORBEN'));
await save({ code: 'HIDDEN', is_public: false });
assert.ok(!(await codes(ANA)).includes('HIDDEN')); assert.equal((await apply(ANA, ta, 'HIDDEN')).ok, true);
ok('first booking, new, existing, student and selected customers; private codes are not listed');

// 7. Automatic and combined offers
await save({ code: 'AUTOTEN', value_paise: 1000, is_automatic: true, can_combine: true, services: ['Flight', 'RideMate'] });
await save({ code: 'AUTO20', value_paise: 2000, is_automatic: true, can_combine: true, services: ['Flight', 'RideMate'] });
await save({ code: 'PLUS', value_paise: 1500, can_combine: true });
await save({ code: 'PLUSTWO', value_paise: 1500, can_combine: true });
t = await price(BEN, { type: 'Flight' });
assert.equal(await total(t), 1180);
await apply(BEN, t, 'PLUS'); assert.equal(await total(t), 1165);
await apply(BEN, t, 'PLUSTWO'); assert.equal(await total(t), 1185); // a third one replaces the others
await apply(BEN, t, 'HUGE'); assert.equal(await total(t), 1000);
const seen = await call(BEN, `public.get_booking_offers('${t.b}')`);
assert.ok(seen.open && seen.offers.length > 3 && seen.offers.every((o) => o.discount_paise > 0));
assert.deepEqual(seen.applied.map((a) => a.code), ['HUGE']);
ok('the best automatic offer is taken alone; two coupons only when both allow it');

// 8. Refund and cancellation
await accept(BEN, t); await capture(BEN, t);
await root("UPDATE public.payments SET gateway_refund_state = 'refunded' WHERE booking_id = $1", [t.b]);
assert.equal(await use(t), 'refunded');
t = await price(BEN); await apply(BEN, t, 'HALF'); await call(BEN, `public.cancel_booking('${t.b}', 'Changed my mind')`);
assert.equal(await use(t), 'released');
const report = await call(BOSS, 'public.get_promotion_report()');
assert.deepEqual([report.paid_bookings, report.discount_paise, report.fees_after_paise, report.services.Train.paid], [1, 5000, 15000, 1]);
const mine = (await call(STAFF, 'public.get_coupons()'));
assert.equal(mine.can_change, false); assert.equal(mine.coupons.find((c) => c.code === 'FORBEN').people, null); assert.equal(mine.coupons.find((c) => c.code === 'SAVE50').used, 1);
ok('a full refund and a cancellation give the coupon back; the report counts paid bookings only');

// 9. A shared ride: only the platform fee gets smaller
await db.exec(`SET session_replication_role = replica;
  INSERT INTO public.rides (id, rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, existing_occupants, seats_offered, max_detour_meters, status, contribution_paise, fee_tax_percent, payment_mode)
    VALUES ('${id(8)}', '${DRIVER}', '${id(7)}', 'Start', 'Start', 17, 80, 'End', 'End', 17, 79, now(), now() + interval '3 hours', 1, 2, 1000, 'COMPLETED', 30000, 18, 'live');`);
const ride = async (key, status) => {
  await db.exec(`SET session_replication_role = replica; INSERT INTO public.ride_bookings (id, booking_reference, ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, status, idempotency_key, expires_at, contribution_paise, platform_fee_paise, transaction_fee_paise, tax_paise, payment_timing)
    VALUES ('${id(key)}', 'RM-T${key}', '${id(8)}', '${ANA}', 1, 'Start', 17, 80, 'End', 17, 79, 0, 1, '${status}', gen_random_uuid(), now(), 30000, 6000, 200, 1116, 'after'); SET session_replication_role = origin;`);
  return id(key);
};
const row = async (b) => (await root('SELECT contribution_paise c, platform_fee_paise f, transaction_fee_paise x, tax_paise t, discount_paise d FROM public.ride_bookings WHERE id = $1', [b]))[0];
let r = await ride(6, 'CONFIRMED');
assert.match((await apply(ANA, { b: r }, 'SAVE50')).error, /when you pay/);
r = await ride(9, 'COMPLETED');
await call(BOSS, `public.set_coupon_active('${save50}', true)`);
await apply(ANA, { b: r }, 'SAVE50'); assert.deepEqual(await row(r), { c: 30000, f: 1000, x: 200, t: 216, d: 5000 });
await apply(ANA, { b: r }, 'HUGE'); assert.deepEqual(await row(r), { c: 30000, f: 0, x: 200, t: 36, d: 6000 });
await apply(ANA, { b: r }, 'HALF'); assert.deepEqual(await row(r), { c: 30000, f: 3000, x: 200, t: 576, d: 3000 });
const card = await call(ANA, `public.get_ride_booking_payment('${r}')`);
assert.deepEqual([card.amount_paise, card.platform_fee_paise, card.discount_paise, card.share_paise], [33776, 6000, 3000, 30000]);
await call(ANA, `public.remove_coupon('${r}')`); assert.deepEqual(await row(r), { c: 30000, f: 6000, x: 200, t: 1116, d: 0 });
await apply(ANA, { b: r }, 'HALF');
await root(`INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise, tax_paise, mode) SELECT id, passenger_id, '${DRIVER}', 33776, 3776, 576, 'live' FROM public.ride_bookings WHERE id = $1`, [r]).catch(async (e) => {
  assert.match(e.message, /ACCEPT|POLICY/); // the rules must be accepted first; that has its own tests
  await db.exec('ALTER TABLE public.ride_payments DISABLE TRIGGER ride_acceptance');
  await root(`INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, fee_paise, tax_paise, mode) SELECT id, passenger_id, '${DRIVER}', 33776, 3776, 576, 'live' FROM public.ride_bookings WHERE id = $1`, [r]);
});
assert.equal(await use({ b: r }), 'locked');
assert.match((await apply(ANA, { b: r }, 'SAVE50')).error, /already started/);
await root("UPDATE public.ride_payments SET gateway_payment_id = 'pay_R1', state = 'payout_due' WHERE booking_id = $1", [r]);
assert.equal(await use({ b: r }), 'used');
assert.equal(await val('SELECT private.ride_payable_paise(p) FROM public.ride_payments p WHERE booking_id = $1', [r]), 30000);
// The automatic offer comes when the ride is completed
await db.exec(`UPDATE public.ride_bookings SET status = 'COMPLETED' WHERE id = '${id(6)}'`);
assert.deepEqual(await row(id(6)), { c: 30000, f: 4000, x: 200, t: 756, d: 2000 });
ok('on a ride only the platform fee and its tax get smaller; the driver receives the full share');

// 10. Guessing codes
t = await price(BEN);
for (let k = 0; k < 15; k += 1) await apply(BEN, t, `GUESS${k}`);
assert.match((await apply(BEN, t, 'HALF')).error, /Too many/);
ok('guessing codes stops after 15 tries in an hour');

// 11. Campaigns and texts
const info = async () => call('', 'public.get_public_agency_info()', 'anon');
assert.deepEqual((await info()).campaigns, []);
const list = await call(BOSS, 'public.get_campaigns()');
const newYear = list.campaigns[0];
assert.deepEqual([newYear.title, newYear.is_active], ['New Year. New Journeys.', false]);
const camp = { ...newYear, starts_at: day(-1), ends_at: day(2), coupon_id: save50, is_active: true };
for (const link of ['https://bad.example', '//bad.example', 'javascript:alert(1)', '/a"b']) await assert.rejects(call(BOSS, `public.save_campaign(${j({ ...camp, link })})`), /INVALID_CAMPAIGN/);
await assert.rejects(call(BOSS, `public.save_campaign(${j({ ...camp, title: '<script>' })})`), /plain text/);
await call(BOSS, `public.save_campaign(${j(camp)})`);
assert.deepEqual((await info()).campaigns.map((c) => [c.title, c.code]), [['New Year. New Journeys.', 'SAVE50']]);
await call(BOSS, `public.set_coupon_active('${save50}', false)`);
assert.equal((await info()).campaigns[0].code, null);
await assert.rejects(call(BOSS, `public.delete_campaign('${newYear.id}')`), /off first/);
await db.exec(`UPDATE public.campaigns SET starts_at = now() - interval '3 days', ends_at = now() - interval '1 minute'`);
assert.deepEqual((await info()).campaigns, []);
for (const bad of [{ announcement: '<img src=x>' }, { whatsapp: '123' }, { instagram: 'http://instagram.com/a' }, { instagram: 'https://evil.com/instagram.com/a' }, { app_url: 'https://example.com/app' }]) await assert.rejects(call(BOSS, `public.save_site_settings(${j(bad)})`), /INVALID_SETTING/);
await call(BOSS, `public.save_site_settings(${j({ announcement: 'Hello', whatsapp: '90000 00000', instagram: 'https://www.instagram.com/yatrasetu', featured: ['train', 'x'], secret: 'no' })})`);
assert.deepEqual((await info()).site, { announcement: 'Hello', whatsapp: '919000000000', instagram: 'https://www.instagram.com/yatrasetu', featured: ['train'] });
ok('campaigns show only while they run, link only inside the website, and texts take no HTML');
console.log('ALL COUPON TESTS PASSED');
process.exit(0);
