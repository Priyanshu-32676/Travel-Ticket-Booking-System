// Flights from request to payment, changed fares, quotations that expire, the bus switch, and the train flow as it always was.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [ANA, BEN, STAFF, BOSS] = [1, 2, 3, 4].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await root(sql, params))[0] ?? {})[0];
let claims = '';
async function call(user, expr, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET request.jwt.claims = '${claims}'; SET ROLE ${role};`);
  try { return (await db.query(`SELECT ${expr} AS r`)).rows[0].r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = ''; SET request.jwt.claims = '';"); }
}
const ok = (m) => console.log(`PASS: ${m}`);
const j = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;

for (const [u, role] of [[ANA, 'customer'], [BEN, 'customer'], [STAFF, 'admin'], [BOSS, 'admin']]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u.slice(0, 3)}@example.com`]);
  await root("INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9000000000') ON CONFLICT (id) DO NOTHING", [u]);
  await root('INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role', [u, role]);
}
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, false), ($2, true)', [STAFF, BOSS]);
if (!await val('SELECT count(*)::int FROM public.agency_settings')) await db.exec("INSERT INTO public.agency_settings (agency_name, phone, email) VALUES ('Test', '1', 'a@example.com')");

const people = [{ full_name: 'Ana Test', age: 30, gender: 'female', passenger_type: 'adult' }];
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const book = (user, type, extra = '') => call(user, `public.create_booking(p_travel_type => '${type}', p_source => 'Vijayawada', p_destination => 'Delhi', p_journey_date => '${day(20)}', p_passengers => ${j(people)}${extra})`);
const state = async (b) => val('SELECT status FROM public.bookings WHERE id = $1', [b]);
const offer = { airline: 'Test Air', flight_number: 'TA 101', departs_at: `${day(20)}T09:30`, arrives_at: `${day(20)}T11:45`, cabin: 'economy', stops: 'Non-stop', baggage: '15 kg', cancellation: 'The airline keeps 3,000 rupees.', hack: 'x' };
const quote = async (b, amount, extra = '') => (await call(STAFF, `public.create_quotation(p_booking_id => '${b}', p_amount => ${amount}, p_service_charge => 200${extra})`)).quotation_id;
const notices = (u, title) => val('SELECT count(*)::int FROM public.notifications WHERE user_id = $1 AND title = $2', [u, title]);

// 1. Flight request
const { booking_id: flight } = await book(ANA, 'Flight', `, p_return_date => '${day(25)}', p_flight => ${j({ cabin: 'business', time: 'morning', stops: 'nonstop', baggage: 'extra', flexible_days: 2, airline: '  Any Air ', role: 'admin' })}`);
assert.deepEqual(await val('SELECT flight FROM public.bookings WHERE id = $1', [flight]), { cabin: 'business', time: 'morning', stops: 'nonstop', baggage: 'extra', flexible_days: 2, airline: 'Any Air' });
assert.equal((await val('SELECT flight FROM public.bookings WHERE id = $1', [(await book(BEN, 'Flight')).booking_id])).cabin, 'economy');
for (const bad of [{ cabin: 'cockpit' }, { time: 'x' }, { flexible_days: 9 }, { flexible_days: '1; drop' }, { airline: 'a'.repeat(81) }]) await assert.rejects(book(ANA, 'Flight', `, p_flight => ${j(bad)}`), /VALIDATION_ERROR/);
ok('a flight request keeps cabin, time, stops, baggage, flexible days and airline, and nothing else');

// 2. The offer
await call(STAFF, `public.start_booking_review('${flight}')`);
await assert.rejects(quote(flight, 9000, `, p_offer => ${j({ airline: 'Test Air' })}`), /flight number/);
await assert.rejects(quote(flight, 9000, `, p_offer => ${j({ ...offer, departs_at: 'tomorrow' })}`), /flight times/);
await assert.rejects(call(ANA, `public.create_quotation(p_booking_id => '${flight}', p_amount => 1)`), /FORBIDDEN_ROLE/);
let q = await quote(flight, 9000, `, p_offer => ${j(offer)}`);
const { hack: _drop, ...clean } = offer;
assert.deepEqual(await val('SELECT offer FROM public.quotations WHERE id = $1', [q]), clean);
await call(STAFF, `public.revise_quotation('${q}')`);
assert.equal(await val('SELECT count(*)::int FROM public.quotations WHERE booking_id = $1', [flight]), 0);
q = await quote(flight, 9000, `, p_offer => ${j(offer)}`);
await call(STAFF, `public.send_quotation('${q}')`);
assert.equal(await state(flight), 'quotation_sent');
assert.equal(await val("SELECT count(*)::int FROM public.email_outbox WHERE booking_id = $1 AND event_type = 'QUOTATION_RECEIVED'", [flight]), 1);
ok('the offer needs airline and flight number; a wrong draft can be thrown away; sending it writes the e-mail and the notice');

// 3. The fare changes: before the answer, after the answer, and not after the payment page was opened
await assert.rejects(call(BOSS, `public.revise_quotation('${q}')`), /FORBIDDEN_ROLE/);
await assert.rejects(call(ANA, `public.revise_quotation('${q}')`), /FORBIDDEN_ROLE/);
await call(STAFF, `public.revise_quotation('${q}', 'The airline raised the fare')`);
assert.deepEqual([await state(flight), await val('SELECT status FROM public.quotations WHERE id = $1', [q]), await notices(ANA, 'New Quotation Coming')], ['under_review', 'expired', 1]);
await assert.rejects(call(ANA, `public.accept_quotation('${q}')`), /INVALID_STATUS/);
q = await quote(flight, 9500, `, p_offer => ${j(offer)}`);
await call(STAFF, `public.send_quotation('${q}')`);
await call(ANA, `public.accept_quotation('${q}')`);
await call(STAFF, `public.revise_quotation('${q}')`);
await assert.rejects(val('SELECT public.reserve_razorpay_order($1, $2, $3)', [ANA, flight, q]), /INVALID_STATUS/);
q = await quote(flight, 9700, `, p_offer => ${j(offer)}`);
await call(STAFF, `public.send_quotation('${q}')`);
await call(ANA, `public.accept_quotation('${q}')`);
const order = await val('SELECT public.reserve_razorpay_order($1, $2, $3)', [ANA, flight, q]);
assert.equal(Number(order.amount_paise), 990000);
await assert.rejects(call(STAFF, `public.revise_quotation('${q}')`), /PAYMENT_STARTED/);
ok('a changed fare withdraws the quotation until the payment page was opened; then the price is fixed');

// 4. Time
const until = (sql) => root(`UPDATE public.quotations SET valid_until = ${sql} WHERE id = $1`, [q]);
await until("now() - interval '1 hour'");
assert.equal(await val('SELECT private.expire_old_quotations()'), 0); // an order exists: a late payment must still find its booking
assert.equal(await state(flight), 'payment_pending');
await assert.rejects(val('SELECT public.reserve_razorpay_order($1, $2, $3)', [ANA, flight, q]), /QUOTATION_EXPIRED/);
for (const bad of ["now() - interval '1 day'", "now() + interval '31 days'"]) await assert.rejects(call(STAFF, `public.extend_quotation('${q}', ${bad})`), /VALIDATION_ERROR/);
await assert.rejects(call(ANA, `public.extend_quotation('${q}', now() + interval '1 day')`), /FORBIDDEN_ROLE/);
await call(STAFF, `public.extend_quotation('${q}', now() + interval '1 day')`);
assert.equal((await val('SELECT public.reserve_razorpay_order($1, $2, $3)', [ANA, flight, q])).amount_paise, order.amount_paise);
await db.exec("UPDATE public.razorpay_orders SET gateway_order_id = 'order_test1', state = 'ready' WHERE true");
await val("SELECT public.capture_razorpay_payment('order_test1', 'pay_test1', 990000, 'INR')");
assert.equal(await state(flight), 'payment_verified');
await assert.rejects(call(STAFF, `public.extend_quotation('${q}', now() + interval '2 days')`), /INVALID_STATUS/);
ok('more time at the same price works after the payment page was opened, and the payment lands on the same booking');

// 5. Expiry by itself
const waiting = [];
for (const accept of [false, true]) {
  const { booking_id: b } = await book(BEN, 'Flight');
  await call(STAFF, `public.start_booking_review('${b}')`);
  const quoted = await quote(b, 5000);
  await call(STAFF, `public.send_quotation('${quoted}')`);
  if (accept) await call(BEN, `public.accept_quotation('${quoted}')`);
  waiting.push([b, quoted]);
}
assert.equal(await val('SELECT private.expire_old_quotations()'), 0);
await db.exec(`UPDATE public.quotations SET valid_until = now() - interval '9 days' WHERE id = '${waiting[0][1]}'`);
assert.equal(await val('SELECT private.expire_old_quotations()'), 0); // old records are left alone
await db.exec(`UPDATE public.quotations SET valid_until = now() - interval '1 minute', created_at = '2026-12-28' WHERE id = '${waiting[0][1]}'`);
assert.equal(await val('SELECT private.expire_old_quotations()'), 0); // so are bookings from before this rule
await db.exec(`UPDATE public.quotations SET created_at = now() WHERE id = '${waiting[0][1]}'`);
await db.exec(`UPDATE public.quotations SET valid_until = now() - interval '1 minute' WHERE id IN ('${waiting[0][1]}', '${waiting[1][1]}')`);
assert.equal(await val('SELECT private.expire_old_quotations()'), 2);
for (const [b] of waiting) assert.equal(await state(b), 'under_review');
assert.deepEqual([await notices(BEN, 'Quotation Expired'), await notices(STAFF, 'Quotation Expired'), await val('SELECT private.expire_old_quotations()')], [2, 2, 0]);
await quote(waiting[1][0], 5100); // a new one can be made
ok('quotations close by themselves, also accepted ones nobody paid, and both sides are told once');

// 6. Buses
await assert.rejects(book(ANA, 'Bus'), /COMING_SOON/);
assert.equal((await call(ANA, 'public.get_public_agency_info()')).bus_enabled, false);
assert.deepEqual([await call(ANA, 'public.bus_waitlist()'), await call(ANA, 'public.bus_waitlist(true)'), await call(ANA, 'public.bus_waitlist(true)'), await call(BEN, 'public.bus_waitlist(true)'), await call(BEN, 'public.bus_waitlist(false)')], [false, true, true, true, false]);
await assert.rejects(call(ANA, 'public.bus_waitlist(true)', 'anon'), /permission denied/);
await assert.rejects(call(ANA, '(SELECT count(*) FROM public.service_waitlist)'), /permission denied/);
for (const who of [ANA, STAFF]) await assert.rejects(call(who, 'public.set_bus_bookings(true)'), /FORBIDDEN/);
await assert.rejects(call(ANA, 'public.get_service_settings()'), /FORBIDDEN/);
assert.deepEqual(await call(STAFF, 'public.get_service_settings()'), { bus_enabled: false, bus_waiting: 1, can_change: false });
claims = JSON.stringify({ aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 3600 }] });
await assert.rejects(call(BOSS, 'public.set_bus_bookings(true)'), /CONFIRM_IDENTITY/);
claims = '';
assert.deepEqual(await call(BOSS, "public.set_bus_bookings(true, 'contract signed')"), { bus_enabled: true, told: 1 });
assert.deepEqual([await notices(ANA, 'Bus Booking Is Open'), await notices(BEN, 'Bus Booking Is Open'), await val("SELECT count(*)::int FROM public.email_outbox WHERE event_type = 'BUS_OPEN'")], [1, 0, 1]);
const { booking_id: bus } = await book(ANA, 'Bus');
await call(STAFF, `public.start_booking_review('${bus}')`);
await call(BOSS, 'public.set_bus_bookings(false)');
await assert.rejects(quote(bus, 700), /COMING_SOON/);
assert.equal(await val("SELECT count(*)::int FROM public.audit_logs WHERE action = 'SET_BUS_BOOKINGS'"), 2);
ok('buses: closed for requests, quotations and payments until a Super Admin opens them; those who asked are told once');

// 7. Trains: exactly the call the website made before this change, from request to payment
const { booking_id: train } = await call(BEN, `public.create_booking(p_travel_type => 'Train', p_source => 'Vijayawada', p_destination => 'Delhi', p_journey_date => '${day(9)}', p_return_date => NULL, p_special_requirements => NULL,
  p_passengers => ${j([{ ...people[0], berth_preference: 'Lower' }])}, p_booking_type => 'normal', p_train_number_or_name => '12727', p_train_class => '3A', p_boarding_station => 'BZA')`);
assert.deepEqual((await root('SELECT train_class, boarding_station, booking_type, flight FROM public.bookings WHERE id = $1', [train]))[0], { train_class: '3A', boarding_station: 'BZA', booking_type: 'normal', flight: null });
await call(STAFF, `public.start_booking_review('${train}')`);
const tq = (await call(STAFF, `public.create_quotation(p_booking_id => '${train}', p_amount => 1500, p_service_charge => 50, p_notes => 'x', p_valid_until => now() + interval '1 day')`)).quotation_id;
assert.equal(await val('SELECT offer FROM public.quotations WHERE id = $1', [tq]), null);
await call(STAFF, `public.send_quotation('${tq}')`);
await call(BEN, `public.accept_quotation('${tq}')`);
assert.equal(Number((await val('SELECT public.reserve_razorpay_order($1, $2, $3)', [BEN, train, tq])).amount_paise), 155000);
await db.exec(`UPDATE public.razorpay_orders SET gateway_order_id = 'order_test2', state = 'ready' WHERE booking_id = '${train}'`);
await val("SELECT public.capture_razorpay_payment('order_test2', 'pay_test2', 155000, 'INR')");
assert.equal(await state(train), 'payment_verified');
assert.equal(await val("SELECT count(*)::int FROM pg_proc WHERE proname IN ('create_booking', 'create_quotation')"), 2); // one of each: two would make calls ambiguous
ok('the train flow is unchanged');
await db.close();
