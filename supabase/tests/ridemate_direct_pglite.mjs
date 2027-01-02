// RideMate payment "direct": the fee in the app before the ride, the driver's share straight to the driver afterwards.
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
  await root('UPDATE public.rides SET route_distance_meters = 90000 WHERE id = $1', [r.ride_id]); // ₹600 of petrol: an average of ₹150 for each of 4 people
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
await root(`UPDATE public.ride_compliance_items SET status = 'documented', reference = 'Private test only' WHERE needed_for <> '{}'`);
await flag('payments_enabled', true); await mode('live');
await call(ADMIN, 'public.set_ride_fuel_prices($1, NULL)', [{ petrol: 10000 }]);
await call(DRIVER, 'public.set_ride_vehicle_mileage($1, 15)', [car]);
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);

const timing = (value) => call(ADMIN, 'public.set_ride_payment_timing($1, NULL)', [value]);
const show = (on, who = DRIVER) => call(who, `public.show_ride_upi_to_passengers(${on})`);
const upi = (who, b) => call(who, `public.open_ride_share_upi('${b}')`);
const sent = (who, b) => call(who, `public.mark_ride_share_sent('${b}')`);
const answer = (who, b, yes) => call(who, `public.answer_ride_share('${b}', ${yes})`);
const notes = async (who, kind) => (await root('SELECT title, body FROM public.ride_notifications WHERE user_id = $1 AND event_type = $2 ORDER BY created_at, id', [who, kind]));
const list = async (who, role) => (await as(who, `SELECT public.get_my_ride_payments('${role}') AS r`)).map((x) => x.r);
async function pay(who, b, name) {
  const reserved = await service(`public.reserve_ride_payment('${who}', '${b}')`);
  await root(`UPDATE public.ride_payments SET gateway_order_id = $1, state = 'ready' WHERE booking_id = $2`, [`order_${name}`, b]);
  await service(`public.record_ride_payment('order_${name}', 'pay_${name}', ${reserved.amount_paise}, 'INR', 'upi', now(), 100)`);
  return reserved;
}
async function travel(who, ride, b, end = 'COMPLETED') {
  await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [ride]);
  const { code } = await call(who, `public.issue_ride_start_code('${b}')`);
  await call(DRIVER, `public.advance_ride_booking('${b}', 'DRIVER_ARRIVED')`);
  await call(DRIVER, `public.verify_ride_start_code('${b}', '${code}')`);
  if (end) await call(DRIVER, `public.advance_ride_booking('${b}', '${end}')`);
}
const priced = async (hours) => { const r = await draft(hours); await share(r, 15000); await publish(r); return r; };

// --- The driver's consent
await timing('direct');
const first = await draft(30);
await fails(share(first, 15000), /PAYOUT_REQUIRED: Confirm that your passengers may see your UPI ID/);
await timing('before');
const early = await priced(60);
await timing('direct');
assert.equal((await call(ANITA, `public.get_ride_contributions(ARRAY['${early}']::uuid[])`))[early].timing, 'before'); // published before the driver agreed
const old = (await book(BALA, early)).booking_id;
assert.equal((await seen(BALA, old)).timing, 'before');
await fails(show(true, ANITA), /PAYOUT_REQUIRED/);
await fails(show('NULL'), /VALIDATION_ERROR/);
await show(true); await show(true);
assert.equal((await root(`SELECT count(*)::int n FROM public.ride_verification_audit WHERE action = 'SHOW_UPI_TO_PASSENGERS'`))[0].n, 1);
await share(first, 15000); await publish(first);
ok('a driver agrees first that passengers see the UPI ID; until then everything goes through the platform as before');

// --- Only the fee in the app, and no start code without it
const a = (await book(ANITA, first)).booking_id;
const s = (await root('SELECT * FROM public.ride_bookings WHERE id = $1', [a]))[0];
const fee = s.platform_fee_paise + s.transaction_fee_paise;
assert.deepEqual([s.payment_timing, s.contribution_paise, fee], ['direct', 15000, 3200]);
const before = await seen(ANITA, a);
assert.deepEqual([before.timing, before.amount_paise, before.share_paise, before.share_state], ['direct', 3200, 15000, null]);
assert.equal((await seen(DRIVER, a)).amount_paise, 15000);
await root(`UPDATE public.rides SET departure_at = now() + interval '30 minutes' WHERE id = $1`, [first]);
await fails(call(ANITA, `public.issue_ride_start_code('${a}')`), /PAYMENT_REQUIRED: Pay on the booking page/);
await fails(upi(ANITA, a), /INVALID_STATUS/); // no UPI ID before the ride is over and the fee is paid
await fails(sent(ANITA, a), /INVALID_STATUS/);
assert.equal((await pay(ANITA, a, 'A')).amount_paise, 3200);
assert.deepEqual([(await state(a)).state, (await state(a)).fee_paise], ['paid', 3200]);
assert.match((await notes(ANITA, 'RIDE_PAID'))[0].body, /After the ride you pay ₹150 to your driver by UPI/);
assert.match((await notes(DRIVER, 'RIDE_PAID'))[0].body, /pays your share of ₹150 to you by UPI after the ride/);
await fails(upi(ANITA, a), /INVALID_STATUS/);
ok('the passenger pays only the fee in the app, and gets neither the start code nor the UPI ID without it');

// --- After the ride: the UPI ID for these two people only, and what each of them says
await travel(ANITA, first, a);
assert.equal((await state(a)).state, 'fee_kept');
assert.match((await notes(ANITA, 'PAYMENT_DUE'))[0].body, /Please pay ₹150 to your driver by UPI/);
assert.equal((await seen(ANITA, a)).share_state, 'due');
const open = await upi(ANITA, a);
assert.deepEqual([open.paise, open.name, open.owner, open.test, open.sealed.startsWith('enc:')], [15000, 'Dev Kumar', DRIVER, false, true]);
assert.equal((await upi(DRIVER, a)).paise, 15000);
for (const attempt of [() => upi(BALA, a), () => sent(BALA, a), () => sent(DRIVER, a), () => answer(ANITA, a, true), () => answer(BALA, a, true)]) await fails(attempt(), /NOT_FOUND/);
await fails(answer(DRIVER, a, false), /INVALID_STATUS/); // nobody said that it was sent
await sent(ANITA, a); await sent(ANITA, a);
assert.equal((await notes(DRIVER, 'SHARE_SENT')).length, 1);
assert.equal((await seen(DRIVER, a)).share_state, 'sent');
await answer(DRIVER, a, false);
assert.equal((await seen(ANITA, a)).share_state, 'due');
assert.match((await notes(ANITA, 'SHARE_NOT_RECEIVED'))[0].body, /Check your UPI app before you pay again/);
await sent(ANITA, a); await answer(DRIVER, a, true); await answer(DRIVER, a, true);
await fails(answer(DRIVER, a, false), /INVALID_STATUS/);
await fails(upi(ANITA, a), /INVALID_STATUS/); // closed again
assert.deepEqual([(await seen(ANITA, a)).share_state, (await notes(ANITA, 'SHARE_RECEIVED')).length], ['received', 1]);
const [mine] = await list(ANITA, 'passenger'), [theirs] = await list(DRIVER, 'driver');
assert.deepEqual([mine.amount_paise, mine.share_paise, mine.timing, mine.share_state], [3200, 15000, 'direct', 'received']);
assert.deepEqual([theirs.payout_paise, theirs.payout_utr, theirs.due_paise, theirs.share_state], [15000, null, null, 'received']);
ok('after the ride the passenger pays the driver, the driver confirms, and nobody else can look or answer');

// --- The books: the fee is ours, the share was never here
const day = (await root(`SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text d`))[0].d;
const books = await call(ADMIN, `public.get_ride_accounts('${day}', '${day}')`);
assert.deepEqual([books.collected, books.drivers_due, books.drivers_paid, books.undecided, books.percent_fee, books.fixed_fee, books.net], [3200, 0, 0, 0, 3000, 200, 3100]);
const settled = await call(ADMIN, `public.get_ride_settlements('all')`);
const row = settled.rows.find((r) => r.booking_id === a);
assert.deepEqual([row.state, row.share_paise, row.direct_paise, row.share_state, row.payable_paise, settled.totals.fees, settled.totals.to_send], ['fee_kept', 0, 15000, 'received', 0, 3200, 0]);
assert.equal((await call(ADMIN, 'public.get_ride_settlements()')).rows.length, 0); // nothing to do for the office
ok('only the fee is in the accounts, and nothing waits to be sent to the driver');

// --- Cancelled, no-show and a refund after a check
const second = await priced(90), third = await priced(120);
const cancelled = (await book(ANITA, second)).booking_id;
await pay(ANITA, cancelled, 'B');
await call(DRIVER, `public.cancel_ride_booking('${cancelled}', 'Vehicle problem')`);
assert.deepEqual([(await state(cancelled)).state, (await seen(ANITA, cancelled)).share_state], ['refund_due', null]);
const absent = (await book(CHARU, third)).booking_id;
await pay(CHARU, absent, 'C');
await root(`UPDATE public.ride_bookings SET status = 'NO_SHOW' WHERE id = $1`, [absent]);
const held = await state(absent);
assert.equal(held.state, 'on_hold');
await fails(call(ADMIN, `public.resolve_ride_payment('${held.id}', 'payout_due', 'Pay the driver')`), /INVALID_STATUS/); // there is nothing to send
await call(ADMIN, `public.resolve_ride_payment('${held.id}', 'fee_kept', 'The passenger did not come')`);
assert.equal((await seen(CHARU, absent)).share_state, null); // did not travel, owes the driver nothing
await call(ADMIN, `public.resolve_ride_payment('${held.id}', 'refund_due', 'Refund after all')`);
await service(`public.record_ride_refund('pay_C', 3200)`);
assert.equal((await state(absent)).state, 'refunded');
ok('a cancellation returns the fee, a no-show is decided by a person, and neither leaves a share to pay');

// --- Reminders, the limit for unpaid rides, and the switch
const fourth = await priced(150);
const late = (await book(BALA, fourth)).booking_id;
await pay(BALA, late, 'D');
await travel(BALA, fourth, late);
await root(`UPDATE public.ride_bookings SET completed_at = now() - interval '25 hours' WHERE id = $1`, [late]);
const remind = async () => (await root('SELECT private.remind_ride_payments() n'))[0].n;
assert.deepEqual([await remind(), await remind()], [1, 0]);
assert.match((await notes(BALA, 'PAYMENT_DUE')).at(-1).body, /Please pay ₹150 to your driver by UPI/);
await root('UPDATE public.ride_feature_flags SET unpaid_ride_limit = 1, unpaid_ride_days = 1 WHERE id = 1');
const fifth = await priced(180);
await root(`UPDATE public.ride_bookings SET completed_at = now() - interval '49 hours' WHERE id = $1`, [late]);
await fails(book(BALA, fifth), /UNPAID_RIDES/);
await sent(BALA, late);
await book(BALA, fifth); // "sent" is enough, until the driver says that nothing came
await show(false);
await fails(upi(BALA, late), /does not show a UPI ID/);
assert.equal((await call(ANITA, `public.get_ride_contributions(ARRAY['${fifth}']::uuid[])`))[fifth].timing, 'before');
await show(true);
await root(`UPDATE public.rides SET payment_mode = 'test' WHERE id = $1`, [fourth]);
assert.deepEqual(Object.keys(await upi(BALA, late)).sort(), ['name', 'paise', 'reference', 'test']); // the sandbox gives out no UPI ID
assert.equal((await state(a)).state, 'fee_kept');
await timing('after');
assert.equal((await seen(ANITA, a)).timing, 'direct');
ok('an unsent share is reminded and counts as unpaid, the driver can take the consent back, and bookings keep their rule');

// --- Nobody reaches the inner functions, and the table still answers to nobody
await fails(as(ANITA, 'UPDATE public.ride_bookings SET share_received_at = now()'), /permission denied/);
await fails(as(ANITA, 'UPDATE public.ride_payout_accounts SET shown_to_passengers_at = now()'), /permission denied/);
await fails(as(ANITA, `SELECT private.ride_timing('${DRIVER}')`), /permission denied/);
ok('the new columns and functions are closed for members');
