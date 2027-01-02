// Legal requirements, policy acceptance, non-commercial limits, complaints, account decisions, insurance status and fraud assistance.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, LEGAL_BASIS, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';
import { DECLARATIONS, POLICY_VERSION } from '../../src/content/ridemate/version.js';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations({ strict: true })) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, ADMIN, ADMIN2] = [1, 2, 3, 5, 6].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, sql, params, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
}
const call = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params))[0]?.r;
const list = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params)).map((x) => x.r);
const fails = (promise, re) => assert.rejects(() => promise, re);
const ok = (m) => console.log(`PASS: ${m}`);
const accept = (who, context, subject = null, version = POLICY_VERSION, points = DECLARATIONS[context]) => call(who, 'public.accept_ride_policies($1, $2, $3, $4)', [context, version, points, subject]);
const flag = (f, on = true) => call(ADMIN, `public.set_ride_feature_flag('${f}', ${on}, 'Approved for this test')`);
const notices = async (who, event) => (await root('SELECT count(*)::int AS n FROM public.ride_notifications WHERE user_id = $1 AND event_type = $2', [who, event]))[0].n;

for (const u of [DRIVER, ANITA, BALA, ADMIN, ADMIN2]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9999999999') ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone`, [u]);
}
for (const a of [ADMIN, ADMIN2]) {
  await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [a]);
  await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [a]);
}

// --- The name: texts that the database writes itself follow a rename
assert.deepEqual(await root(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('public', 'private') AND p.prosrc LIKE '%YatraSetu%'`), []);
assert.equal((await root(`SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('record_ride_payment', 'settle_ride_payment', 'admin_cancel_ride') AND prosrc LIKE '%Yaarido%'`))[0].n, 3);
ok('notices of the database carry the new name');

// --- Nothing that needs a legal basis opens without one
await flag('membership_enabled'); await flag('vehicle_registration_enabled');
const live = () => call(ADMIN, `public.set_ride_payment_mode('live', 'Decided by the owner')`);
await fails(flag('public_rides_enabled'), /COMPLIANCE_REQUIRED/);
await flag('bookings_enabled'); // no lock of its own ...
await fails(root(`SELECT private.require_ride_flag('bookings_enabled')`), /FEATURE_DISABLED/); // ... and no seat is booked while rides are off
await flag('payments_enabled'); await flag('payments_enabled', false); // Sandbox: no approval
await fails(live(), /first: State licence or written legal opinion, Payment provider approval$/); // two locks, not six
await flag('fraud_assistance_enabled'); await flag('fraud_assistance_enabled', false); // the owner's own decision
await fails(call(ANITA, 'public.get_ride_compliance()'), /FORBIDDEN|UNAUTHORIZED/);
await fails(call(ADMIN, `public.set_ride_compliance_item('aggregator_position', true, '', 'The advocate wrote to us on 5 January')`), /VALIDATION_ERROR/);
await fails(as(ADMIN, `UPDATE public.ride_compliance_items SET status = 'documented'`), /permission denied/);
assert.deepEqual((await call(ADMIN, 'public.get_ride_compliance()')).items.map((i) => i.status), Array(10).fill('open'));
const { items } = await call(ADMIN, 'public.get_ride_compliance()');
assert.deepEqual(items.filter((i) => i.needed_for.length).map((i) => [i.key, i.basis]), [['aggregator_position', 'law'], ['payment_provider', 'provider']]);
assert.ok(items.every((i) => i.detail && i.evidence && i.steps), 'every entry says why, what is needed and how to get it');
await root(LEGAL_BASIS);
await live();
for (const f of ['public_rides_enabled', 'payments_enabled', 'fraud_assistance_enabled']) await flag(f);
await root(`SELECT private.require_ride_flag('bookings_enabled')`);
await call(ADMIN, `public.set_ride_feature_flag('bookings_enabled', true, '')`);
assert.equal((await root(`SELECT count(*)::int AS n FROM public.ride_admin_audit WHERE target = 'bookings_enabled' AND details->>'note' = 'No reason given'`))[0].n, 1);
const back = await call(ADMIN, `public.set_ride_compliance_item('payment_provider', false, NULL, 'The provider has taken its approval back')`);
assert.deepEqual(back.switched_off, ['payments_enabled']);
assert.equal((await root('SELECT payments_enabled FROM public.ride_feature_flags'))[0].payments_enabled, false);
await call(ADMIN, `public.set_ride_compliance_item('payment_provider', true, 'Letter 12/2027', 'Written approval of the provider of 5 January')`);
await live(); await flag('payments_enabled');
ok('rides (with their bookings) and live payments open only with what the law and the payment provider ask for, and close when it is taken back');

// --- Maharashtra: cars only
await fails(call(ADMIN, `public.set_ride_region('Maharashtra', true, true, false, true, 'Approved for this test')`), /CARS_ONLY/);
await call(ADMIN, `public.set_ride_region('Maharashtra', true, false, false, true, 'Approved for this test')`);
await call(ADMIN, `public.set_ride_region('Andhra Pradesh', true, true, true, true, 'Approved for this test')`);
await call(ADMIN, `public.set_ride_region('Telangana', true, true, true, true, 'Approved for this test')`);
const advice = await call(ADMIN, `public.set_ride_compliance_item('two_wheeler_position', false, NULL, 'Checked again with the transport office')`);
assert.deepEqual(advice.switched_off, []); // a duty to remember, not a lock
await call(ADMIN, `public.set_ride_compliance_item('two_wheeler_position', true, 'Letter 7/2027', 'Answer of the transport office of 7 January')`);
ok('a State that allows cars only refuses bikes');

// --- Joining
const join = (who) => call(who, `public.register_ride_member('Test Person', '${POLICY_VERSION}', true, true)`);
await fails(join(DRIVER), /POLICY_REQUIRED/);
await fails(accept(DRIVER, 'join', null, 'an-old-version'), /POLICY_CHANGED/);
await fails(accept(DRIVER, 'join', null, POLICY_VERSION, ['terms', 'privacy']), /POLICY_REQUIRED/);
await fails(accept(DRIVER, 'anything', null, POLICY_VERSION, ['terms']), /VALIDATION_ERROR/);
await fails(as(DRIVER, 'SELECT * FROM public.ride_policy_acceptances'), /permission denied/);
for (const u of [DRIVER, ANITA, BALA]) {
  await accept(u, 'join'); await join(u);
  await db.exec(memberPapers(u));
  await call(ADMIN, `public.review_ride_membership('${u}', 'active', 'ok')`);
}
const [first] = await root(`SELECT * FROM public.ride_policy_acceptances WHERE user_id = $1`, [DRIVER]);
assert.deepEqual([first.context, first.policy_version, first.declarations, Boolean(first.result_id), Boolean(first.accepted_at)], ['join', POLICY_VERSION, DECLARATIONS.join, true, true]);
await fails(root('UPDATE public.ride_policy_acceptances SET accepted_at = now()'), /AUDIT_LOCKED/);
await fails(root('DELETE FROM public.ride_policy_acceptances'), /AUDIT_LOCKED/);
for (const [context, points] of Object.entries(DECLARATIONS)) assert.deepEqual((await root('SELECT private.ride_declarations($1) AS d', [context]))[0].d, points, context);
ok('nobody joins without accepting the current policies; the record cannot be changed; website and database ask the same points');

// --- Driver and vehicle
await fails(call(DRIVER, 'public.accept_ride_driver_rules()'), /POLICY_REQUIRED/);
await accept(DRIVER, 'driver'); await call(DRIVER, 'public.accept_ride_driver_rules()');
const addCar = (plate) => call(DRIVER, `public.register_ride_vehicle('sedan', 'Maruti', 'Dzire', '${plate}', 'White', 'Petrol', 5)`);
await fails(addCar('AP39CD5678'), /POLICY_REQUIRED/);
await accept(DRIVER, 'vehicle');
const { vehicle_id: car } = await addCar('AP39CD5678');
await fails(addCar('AP39CD9999'), /POLICY_REQUIRED/);
await db.exec(licence(DRIVER) + vehiclePapers(DRIVER, car));
await call(ADMIN, `public.review_ride_vehicle('${car}', 'approved', 'ok')`);
ok('the driver agreement and each vehicle need their own confirmation');

// --- Publishing: confirmation, 14 rides in 7 days, cost limits
const VJA = [16.5062, 80.648], MID = [17.14, 79.62], HYD = [17.385, 78.4867], LINE = [VJA, [16.85, 80.1], MID, HYD];
await cacheRoute(db, LINE);
async function draft(hours, state = 'Telangana', seats = 3) {
  const r = await call(DRIVER, `public.create_ride($1, 'Benz Circle', 'Vijayawada', $2, $3, 'Ameerpet', 'Hyderabad', $4, $5, now() + make_interval(hours => $6), 1, $7, 1000, 'PUBLIC', true)`, [car, ...VJA, ...HYD, hours, seats]);
  await call(DRIVER, 'public.configure_ride($1, $2, $3)', [r.ride_id, { coordinates: LINE, duration_seconds: 16200 }, { pickup_state: 'Andhra Pradesh', destination_state: state, instant_booking: true }]);
  return r.ride_id;
}
const publish = (ride) => call(DRIVER, `public.publish_ride('${ride}')`);
const ride = await draft(6);
await fails(publish(ride), /POLICY_REQUIRED/);
await accept(DRIVER, 'publish', id(9));
await fails(publish(ride), /POLICY_REQUIRED/); // that was for another ride
const cap = (r) => root('SELECT (private.ride_fare($1, 3)->>\'max_paise\')::integer AS paise, route_distance_meters / 1000 * f.car_paise_per_km AS cost FROM public.rides, public.ride_feature_flags f WHERE rides.id = $1', [r]).then((x) => x[0]);
await root('UPDATE public.ride_feature_flags SET share_above_percent = 0'); // the average itself, as the State limits are measured
const normal = await cap(ride);
assert.ok(Math.abs(normal.paise - normal.cost / 4) <= 100); // driver and three passengers
const [mh] = await root(`UPDATE public.rides SET destination_state = 'maharashtra' WHERE id = $1 RETURNING id`, [ride]);
const strict = await cap(mh.id);
assert.ok(strict.paise * 3 <= strict.cost / 2 && strict.paise * 3 > strict.cost / 2 - 400); // all three together at most half
await root(`UPDATE public.rides SET destination_state = 'telangana' WHERE id = $1`, [ride]);
await accept(DRIVER, 'publish', ride);
await publish(ride);
const days = Array.from({ length: 13 }, (_, i) => new Date(Date.now() + (6 + 11 * (i + 1)) * 3600e3).toISOString());
await call(DRIVER, 'public.repeat_ride($1, $2)', [ride, days]); // covered by what was confirmed for the first ride
assert.equal((await root(`SELECT count(*)::int AS n FROM public.rides WHERE status = 'PUBLISHED'`))[0].n, 14);
const extra = await draft(6 + 11 * 14 + 1);
await accept(DRIVER, 'publish', extra);
await fails(publish(extra), /TOO_MANY_RIDES/);
await root(`UPDATE public.rides SET departure_at = departure_at + interval '3 days', estimated_arrival_at = estimated_arrival_at + interval '3 days' WHERE id = $1`, [extra]);
await publish(extra);
ok('a driver confirms each journey, offers at most 14 rides in 7 days, and never asks for more than a share of the cost');

// --- Booking
let n = 0;
const book = (who, r) => call(who, `public.request_ride_booking($1, 1, 'Pickup', $2, $3, 'Drop', $4, $5, NULL, $6)`, [r, ...VJA, ...HYD, `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`]);
await fails(book(ANITA, ride), /POLICY_REQUIRED/);
await accept(ANITA, 'booking', ride);
const { booking_id: booking } = await book(ANITA, ride);
assert.equal((await root(`SELECT result_id FROM public.ride_policy_acceptances WHERE user_id = $1 AND context = 'booking'`, [ANITA]))[0].result_id, booking);
const seen = await call(ADMIN, 'public.get_ride_details($1)', [ride]);
assert.deepEqual(seen.insurance, { document: 'reviewed', cover: 'not_confirmed', passengers: null });
const log = await list(ADMIN, 'public.get_ride_policy_acceptances($1)', [ANITA]);
assert.match(log[0].reference, /^RB-/);
await fails(as(ANITA, `SELECT public.get_ride_policy_acceptances('${DRIVER}')`), /FORBIDDEN|UNAUTHORIZED/);
ok('a booking needs its own confirmation, and the record names the booking');

// --- Insurance status
const [{ id: policyDoc }] = await root(`SELECT id FROM public.ride_documents WHERE vehicle_id = $1 AND doc_category = 'insurance'`, [car]);
await fails(call(ADMIN, 'public.confirm_ride_insurance($1, true, true, $2)', [policyDoc, 'yes']), /VALIDATION_ERROR/);
await fails(call(DRIVER, 'public.confirm_ride_insurance($1, true, true, $2)', [policyDoc, 'I called them myself today']), /FORBIDDEN|UNAUTHORIZED/);
assert.equal((await call(ADMIN, 'public.confirm_ride_insurance($1, false, NULL, $2)', [policyDoc, 'No answer from the insurer on 5 January'])).cover, 'not_confirmed');
assert.deepEqual(await call(ADMIN, 'public.confirm_ride_insurance($1, true, false, $2)', [policyDoc, 'Branch confirmed the policy by phone on 6 January']), { document_id: policyDoc, document: 'reviewed', cover: 'confirmed', passengers: false });
await root(`UPDATE public.ride_documents SET status = 'suspended' WHERE id = $1`, [policyDoc]);
assert.deepEqual((await root('SELECT private.ride_insurance_status($1) AS s', [car]))[0].s, { document_id: policyDoc, document: 'not_valid', cover: 'not_confirmed', passengers: null });
await root(`UPDATE public.ride_documents SET status = 'approved' WHERE id = $1`, [policyDoc]);
ok('an uploaded or reviewed policy never counts as confirmed cover');

// --- Complaints
const report = async (who, category, b = booking, text = 'The driver asked for more money in cash') => { await accept(who, 'complaint'); return call(who, 'public.submit_ride_report($1, $2, $3)', [category, text, b]); };
await fails(call(ANITA, `public.submit_ride_report('fraud', 'The driver asked for more money', '${booking}')`), /POLICY_REQUIRED/);
await call(ANITA, `public.submit_ride_report('sos', 'I need help now', '${booking}')`); // help never waits
for (const c of ['fake_documents', 'driver_misconduct', 'passenger_misconduct', 'threats', 'extra_charges', 'cancellation', 'payment_dispute', 'theft']) await report(BALA, c, null);
for (const c of ['lost_belongings', 'accident', 'commercial_misuse', 'wrong_vehicle', 'unsafe_driving', 'other']) await report(DRIVER, c, null);
await fails(report(ANITA, 'nonsense', null), /ride_safety_reports_category_check/);
const fraud = await report(ANITA, 'fraud');
assert.match(fraud.report_reference, /^[A-Z]+-/);
const mine = (await list(ANITA, 'public.get_my_ride_reports()')).find((r) => r.id === fraud.report_id);
assert.deepEqual([mine.status, mine.outcome, mine.files, Boolean(mine.booking_reference), Math.round((new Date(mine.decide_by) - new Date(mine.created_at)) / 864e5)], ['OPEN', null, 0, true, 7]);
await call(ANITA, 'public.check_ride_evidence($1)', [fraud.report_id]);
await fails(call(BALA, 'public.check_ride_evidence($1)', [fraud.report_id]), /NOT_FOUND/);
const save = (path, who = ANITA) => as(who, 'SELECT public.save_ride_evidence($1, $2, $3, $4, 10) AS r', [ANITA, fraud.report_id, path, 'image/jpeg'], 'service_role').then((r) => r[0].r.evidence_id);
await fails(call(ANITA, `public.save_ride_evidence('${ANITA}', '${fraud.report_id}', 'x', 'image/jpeg', 10)`), /permission denied/);
const file = await save('a/1.jpg'); for (const x of [2, 3, 4, 5]) await save(`a/${x}.jpg`);
await fails(save('a/6.jpg'), /LIMIT_REACHED/);
await fails(call(ANITA, 'public.open_ride_evidence($1)', [file]), /FORBIDDEN|UNAUTHORIZED/);
assert.equal(await call(ADMIN, 'public.open_ride_evidence($1)', [file]), 'a/1.jpg');
assert.equal((await root(`SELECT count(*)::int AS n FROM public.ride_admin_audit WHERE action = 'OPEN_EVIDENCE'`))[0].n, 1);
const board = await list(ADMIN, 'public.get_ride_admin_reports(true, 0)');
assert.equal(board[0].category, 'sos');
assert.deepEqual(board.map((r) => r.serious), [...board.map((r) => r.serious)].sort((a, b) => b - a));
assert.equal(board.find((r) => r.id === fraud.report_id).evidence.length, 5);
assert.ok(await notices(ADMIN, 'TO_CHECK') >= 4); // sos, threats, theft, accident, unsafe driving
await call(ADMIN, `public.update_ride_report('${fraud.report_id}', 'IN_REVIEW', '')`);
assert.ok((await root('SELECT acknowledged_at FROM public.ride_safety_reports WHERE id = $1', [fraud.report_id]))[0].acknowledged_at);
await call(ADMIN, `public.update_ride_report('${fraud.report_id}', 'RESOLVED', 'Internal: spoke to both', 'We warned the driver. Please do not pay in cash.')`);
const closed = (await list(ANITA, 'public.get_my_ride_reports()')).find((r) => r.id === fraud.report_id);
assert.deepEqual([closed.status, closed.outcome, JSON.stringify(closed).includes('Internal')], ['RESOLVED', 'We warned the driver. Please do not pay in cash.', false]);
assert.equal(await notices(ANITA, 'REPORT_UPDATE'), 2);
await fails(call(ANITA, 'public.check_ride_evidence($1)', [fraud.report_id]), /NOT_FOUND/);
ok('complaints have a reference, private evidence, 24-hour and 7-day dates, and an answer the person can read');

// --- Fraud assistance
const claim = (who, r, paise) => call(who, 'public.submit_ride_fraud_claim($1, $2, $3)', [r, paise, 'I paid the driver twice and he did not come']);
await flag('fraud_assistance_enabled', false);
await fails(claim(ANITA, fraud.report_id, 250000), /FEATURE_DISABLED/);
await flag('fraud_assistance_enabled');
await fails(claim(BALA, fraud.report_id, 250000), /NOT_FOUND/);
const { report_id: noBooking } = await report(ANITA, 'fraud', null);
await fails(claim(ANITA, noBooking, 250000), /NOT_ELIGIBLE/);
await claim(ANITA, fraud.report_id, 250000);
await fails(claim(ANITA, fraud.report_id, 250000), /DUPLICATE_CLAIM/);
const { report_id: again } = await report(ANITA, 'payment_dispute');
await fails(claim(ANITA, again, 1000), /DUPLICATE_CLAIM/);
const [c1] = await list(ADMIN, 'public.get_ride_fraud_claims()');
const decide = (approve, verified, recovered, amount, code = null, reason = 'Compared the payment proof') => call(ADMIN, 'public.decide_ride_fraud_claim($1, $2, $3, $4, $5, $6, $7)', [c1.id, approve, verified, recovered, amount, code, reason]);
const max = async (verified, recovered, limit) => { await fails(decide(true, verified, recovered, limit + 1), new RegExp(`At most ₹${(limit / 100).toFixed(2).replace('.', '\\.')} can`)); };
await max(250000, 0, 100000); await max(30000, 0, 30000); await max(80000, 0, 80000); await max(250000, 220000, 30000); await max(50000, 50000, 0);
const limit = (paise) => call(ADMIN, `public.set_ride_fraud_maximum(${paise}, 'Decided by the owner')`);
await fails(limit(100001), /published Fraud Assistance Policy/);
await limit(40000); await max(250000, 0, 40000); await max(30000, 0, 30000);
await limit(100000);
await fails(decide(false, null, null, null, 'unsupported', 'no'), /VALIDATION_ERROR/);
await fails(decide(false, null, null, null, null), /VALIDATION_ERROR/);
await fails(call(ADMIN, `public.mark_ride_fraud_claim_paid('${c1.id}', 'UTR123456789')`), /INVALID_STATUS/);
await fails(root(`UPDATE public.ride_fraud_claims SET status = 'APPROVED', verified_paise = 250000, recovered_paise = 0, approved_paise = 100001, decided_by = $1`, [ADMIN]), /check/);
await decide(true, 250000, 0, 100000);
await fails(decide(true, 250000, 0, 100000), /INVALID_STATUS/);
await call(ADMIN, `public.mark_ride_fraud_claim_paid('${c1.id}', 'UTR123456789')`);
await fails(call(ADMIN, `public.mark_ride_fraud_claim_paid('${c1.id}', 'UTR999999999')`), /INVALID_STATUS/);
const [paid] = await list(ADMIN, 'public.get_ride_fraud_claims()');
assert.deepEqual([paid.status, paid.approved_paise, paid.maximum_paise, paid.remaining_paise, paid.payment_reference, paid.history.map((h) => h.action), paid.evidence.length], ['PAID', 100000, 100000, 250000, 'UTR123456789', ['DECIDE_FRAUD_CLAIM', 'PAY_FRAUD_CLAIM'], 5]);
assert.equal((await root('SELECT count(*)::int AS n FROM public.ride_payments'))[0].n, 0); // never mixed with refunds and settlements
ok('fraud assistance: off until switched on, one claim per incident, at most the smaller of ₹1,000 and the open loss, reasons and audit for all');

// --- Payment
await root(`UPDATE public.ride_bookings SET contribution_paise = 20000, platform_fee_paise = 4000, transaction_fee_paise = 200 WHERE id = $1`, [booking]);
const reserve = () => as(ANITA, `SELECT public.reserve_ride_payment('${ANITA}', '${booking}') AS r`, [], 'service_role').then((r) => r[0].r);
const [{ status: before }] = await root('SELECT status FROM public.ride_bookings WHERE id = $1', [booking]);
const setStatus = (s) => root('UPDATE public.ride_bookings SET status = $2 WHERE id = $1', [booking, s]);
await setStatus('COMPLETED'); // paying is possible only after the ride
await fails(reserve(), /POLICY_REQUIRED/);
await accept(ANITA, 'payment', booking);
assert.equal((await reserve()).amount_paise, 24200);
assert.equal((await reserve()).fresh, false);
await setStatus(before);
ok('the payment rules are confirmed before an order is made');

// --- Account decisions
const action = (kind, { who = ANITA, days = null, vehicle = null, by = ADMIN, rep = null } = {}) => call(by, 'public.take_ride_account_action($1, $2, $3, $4, $5, $6, $7)', [who, kind, 'You broke the booking rules', 'Chat of 5 January and complaint', days, vehicle, rep]);
await fails(action('warning', { by: ANITA }), /FORBIDDEN|UNAUTHORIZED/);
await fails(action('temporary_suspension'), /1 to 365/);
await fails(action('warning', { rep: again, who: BALA }), /not about this member/);
await fails(action('vehicle_removal', { vehicle: car }), /VALIDATION_ERROR/);
await action('warning');
const stop = await action('booking_restriction', { days: 7 });
await accept(ANITA, 'booking', extra);
await fails(book(ANITA, extra), /RESTRICTED/);
const visible = await list(ANITA, 'public.get_my_ride_account_actions()');
assert.deepEqual([visible.length, visible[0].reason, JSON.stringify(visible).includes('Chat of')], [2, 'You broke the booking rules', false]);
const appeal = (who, a) => call(who, 'public.submit_ride_appeal($1, $2)', [a, 'This was a mistake, I was not on that ride']);
await fails(appeal(BALA, stop.action_id), /NOT_FOUND/);
await appeal(ANITA, stop.action_id);
await fails(appeal(ANITA, stop.action_id), /ALREADY_OPEN/);
const [waiting] = await list(ADMIN, 'public.get_ride_account_actions()');
const answer = (by, yes) => call(by, 'public.decide_ride_appeal($1, $2, $3)', [waiting.appeals[0].id, yes, 'The chat shows another person']);
await fails(answer(ADMIN, true), /Someone else/);
await answer(ADMIN2, true);
await book(ANITA, extra);
ok('restrictions stop booking, the member reads the reason but not the evidence, and another reviewer decides the appeal');

await action('publishing_restriction', { who: DRIVER });
const blocked = await draft(24 * 20);
await accept(DRIVER, 'publish', blocked);
await fails(publish(blocked), /RESTRICTED/);
await action('vehicle_removal', { who: DRIVER, vehicle: car });
assert.equal((await root('SELECT verification_status FROM public.ride_vehicles WHERE id = $1', [car]))[0].verification_status, 'suspended');
await action('verification_revocation', { who: DRIVER });
assert.equal((await root('SELECT identity_verification_status FROM public.ride_members WHERE user_id = $1', [DRIVER]))[0].identity_verification_status, 'rejected');
const told = await notices(BALA, 'ACCOUNT_DECISION');
await action('authority_referral', { who: BALA });
assert.deepEqual([await notices(BALA, 'ACCOUNT_DECISION'), (await list(BALA, 'public.get_my_ride_account_actions()')).length], [told, 0]);
await action('temporary_suspension', { who: BALA, days: 3 });
const status = async (u) => (await root('SELECT membership_status FROM public.ride_members WHERE user_id = $1', [u]))[0].membership_status;
assert.equal(await status(BALA), 'suspended');
assert.equal((await root('SELECT private.end_ride_account_actions() AS n'))[0].n, 0);
await root(`UPDATE public.ride_account_actions SET ends_at = now() - interval '1 minute' WHERE action = 'temporary_suspension'`);
assert.equal((await root('SELECT private.end_ride_account_actions() AS n'))[0].n, 1);
assert.equal(await status(BALA), 'active');
await action('temporary_suspension', { who: BALA, days: 3 });
const forever = await action('permanent_suspension', { who: BALA });
await root(`UPDATE public.ride_account_actions SET ends_at = now() - interval '1 minute' WHERE action = 'temporary_suspension'`);
await root('SELECT private.end_ride_account_actions()');
assert.equal(await status(BALA), 'suspended');
await call(ADMIN, `public.lift_ride_account_action('${forever.action_id}', 'New facts from the member')`);
assert.equal(await status(BALA), 'active');
assert.ok((await root('SELECT count(*)::int AS n FROM public.ride_bookings'))[0].n >= 2);
assert.equal((await root(`SELECT count(*)::int AS n FROM public.ride_admin_audit WHERE action = 'ACCOUNT_ACTION'`))[0].n, 9);
ok('every decision works, temporary ones end by themselves, a permanent one stays, and nothing is deleted');

await root(`UPDATE public.ride_members SET created_at = now() - interval '61 days'`);
assert.ok((await root('SELECT private.remind_ride_policies() AS n'))[0].n >= 2);
assert.equal((await root('SELECT private.remind_ride_policies() AS n'))[0].n, 0);
const anon = await root(`SELECT p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace WHERE s.nspname IN ('public', 'private') AND p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE') AND p.proname ~ 'ride_(policies|compliance|account|appeal|fraud|evidence|insurance)'`);
assert.deepEqual(anon, []);
ok('members are reminded of the rules once every three months, and visitors can call none of the new functions');
await db.close();
