// RideMate communication: which notice becomes an e-mail or a browser notice, choices of members, reminders, invitations, unpaid rides, announcements, SMS codes.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { UPI_ARGS, BOOTSTRAP, cacheRoute, licence, memberPapers, migrations, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
// Small stand-ins for the vault, pg_net and pg_cron
await db.exec(`CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets (name TEXT, decrypted_secret TEXT);
  CREATE FUNCTION vault.create_secret(s TEXT, n TEXT) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO vault.decrypted_secrets VALUES (n, s); SELECT gen_random_uuid() $$;
  INSERT INTO vault.decrypted_secrets VALUES ('project_url', 'https://project.example'), ('email_scheduler_secret', 'schedule');
  CREATE SCHEMA net; CREATE TABLE net.calls (url TEXT, headers JSONB);
  CREATE FUNCTION net.http_post(url TEXT, headers JSONB, body JSONB, timeout_milliseconds INTEGER) RETURNS BIGINT LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, headers); SELECT 1::bigint $$;`);
for (const sql of migrations()) await db.exec(sql);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, ANITA, BALA, CHARU, ADMIN] = [1, 2, 3, 4, 5].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
async function as(user, sql, params) {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
}
const call = async (user, expr, params) => (await as(user, `SELECT ${expr} AS r`, params))[0]?.r;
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
await root(`UPDATE public.ride_compliance_items SET status = 'documented', reference = 'Private test only' WHERE needed_for <> '{}'`);
await flag('payments_enabled', true); await call(ADMIN, `public.set_ride_payment_mode('live', NULL)`);
await call(ADMIN, 'public.set_ride_fare_rules((SELECT mileage_limits FROM public.ride_feature_flags), 100, 0, NULL)').catch(() => {});
await root('UPDATE public.ride_feature_flags SET share_below_percent = 100');
await call(DRIVER, `public.save_ride_payout_account('Dev Kumar', ${UPI_ARGS})`);
async function ride(hours, { paise = 0, instant = false } = {}) {
  const r = await call(DRIVER, `public.create_ride($1, 'Benz Circle', 'Vijayawada', $2, $3, 'Ameerpet', 'Hyderabad', $4, $5, now() + make_interval(hours => $6), 1, 3, 1000, 'PUBLIC', true)`, [car, ...VJA, ...HYD, hours]);
  await call(DRIVER, 'public.configure_ride($1, $2, $3)', [r.ride_id, { coordinates: [VJA, [16.85, 80.1], MID, HYD], duration_seconds: 16200 }, { pickup_state: 'Andhra Pradesh', destination_state: 'Telangana', instant_booking: instant }]);
  if (paise) await call(DRIVER, `public.set_ride_contribution('${r.ride_id}', ${paise})`);
  await call(DRIVER, `public.publish_ride('${r.ride_id}')`);
  return r.ride_id;
}
let n = 0;
const book = async (who, rideId) => (await call(who, `public.request_ride_booking($1, 1, 'Pickup', $2, $3, 'Drop', $4, $5, NULL, $6)`, [rideId, ...VJA, ...HYD, `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`])).booking_id;
const notices = (who, type) => root('SELECT * FROM public.ride_notifications WHERE user_id = $1 AND event_type = $2 ORDER BY created_at', [who, type]);
const out = (who, type) => root(`SELECT d.channel || ':' || d.status || coalesce(':' || d.error, '') AS x FROM public.ride_deliveries d WHERE user_id = $1 AND event_type = $2 ORDER BY 1`, [who, type]).then((r) => r.map((x) => x.x));
const set = (who, name, on) => call(who, 'public.set_my_ride_notice_setting($1, $2)', [name, on]);
const clear = () => root('DELETE FROM public.ride_deliveries');
const P256 = 'B'.repeat(87), AUTH = 'a'.repeat(22);
const device = (who, name, host = 'https://fcm.googleapis.com/fcm/send/') => call(who, 'public.save_ride_push_device($1, $2, $3, $4)', [host + name, P256, AUTH, 'Chrome on Android']);

// --- Joining
assert.deepEqual(await out(ANITA, 'MEMBERSHIP_SUBMITTED'), ['email:pending']);
assert.deepEqual((await root(`SELECT DISTINCT n.title FROM public.ride_deliveries d JOIN public.ride_notifications n ON n.id = d.notice_id WHERE d.event_type = 'REVIEW_APPROVED' AND d.channel = 'email' ORDER BY 1`)).map((x) => x.title), ['Vehicle verified', 'You are a verified driver', 'You are a verified member'], 'no e-mail for every single paper');
assert.ok((await root('SELECT count(*)::int AS n FROM net.calls'))[0].n > 0);
assert.deepEqual((await root('SELECT DISTINCT url, headers FROM net.calls')), [{ url: 'https://project.example/functions/v1/send_ridemate_notices', headers: { 'Content-Type': 'application/json', 'x-scheduler-secret': 'schedule' } }]);
ok('joining and verification are sent by e-mail, once each, and the sender is woken');

// --- Devices and choices
await clear();
await fails(device(ANITA, 'x', 'https://evil.example/'), /VALIDATION_ERROR/);
await fails(device(ANITA, 'x', 'https://fcm.googleapis.com.evil.example/'), /VALIDATION_ERROR/);
await fails(device('99999999-9999-4999-8999-999999999999', 'x'), /FORBIDDEN/);
let mine = await device(ANITA, 'phone');
assert.deepEqual([mine.devices.length, mine.push, mine.promotions, mine.email], [1, true, false, true]);
await device(DRIVER, 'car');
await device(BALA, 'phone'); // the same browser, now used by another member
assert.equal((await call(ANITA, 'public.get_my_ride_notice_settings()')).devices.length, 0, 'the first member gets no notices on it any more');
await device(ANITA, 'phone2');
await fails(as(ANITA, 'SELECT * FROM public.ride_push_devices'), /permission denied/);
await fails(as(ANITA, 'SELECT * FROM public.ride_deliveries'), /permission denied/);
for (const f of ['claim_ride_deliveries()', 'get_ride_push_key()', `start_ride_phone_code('${ANITA}')`, `note_ride_payment_failed('x')`]) await fails(call(ANITA, `public.${f}`), /permission denied/);

const r1 = await ride(30), b1 = await book(ANITA, r1);
assert.deepEqual(await out(DRIVER, 'RIDE_REQUEST'), ['email:pending', 'push:pending']);
await set(DRIVER, 'email', false);
await call(DRIVER, `public.respond_ride_booking('${b1}', true)`);
assert.deepEqual(await out(ANITA, 'BOOKING_CONFIRMED'), ['email:pending', 'push:pending']);
const b2 = await book(BALA, r1);
assert.deepEqual(await out(DRIVER, 'RIDE_REQUEST'), ['email:pending', 'push:pending', 'push:pending'], 'optional e-mail is off now');
await set(DRIVER, 'rides', false);
await call(BALA, `public.cancel_ride_booking('${b2}', 'Plan changed')`);
assert.deepEqual(await out(DRIVER, 'BOOKING_CANCELLED'), ['email:pending', 'push:pending'], 'a cancellation is essential');
const b3 = await book(BALA, r1);
assert.equal((await out(DRIVER, 'RIDE_REQUEST')).length, 3, 'nothing leaves the website for ride requests');
assert.equal((await notices(DRIVER, 'RIDE_REQUEST')).length, 3, 'but the list on the website has all of them');
await call(ADMIN, `public.set_ride_feature_flag('chat_enabled', true, 'Approved for this test')`);
await call(ANITA, `public.send_ride_message('${b1}', 'A secret word')`);
assert.deepEqual(await out(DRIVER, 'NEW_MESSAGE'), ['push:pending'], 'chat never by e-mail');
await call(ANITA, `public.send_ride_message('${b1}', 'Another one')`);
assert.equal((await notices(DRIVER, 'NEW_MESSAGE')).length, 1, 'one notice until it is read');
assert.equal((await root(`SELECT count(*)::int AS n FROM public.ride_notifications WHERE body LIKE '%secret%'`))[0].n, 0);
await set(DRIVER, 'chat', false); await root(`UPDATE public.ride_notifications SET is_read = true WHERE event_type = 'NEW_MESSAGE'`);
await call(ANITA, `public.send_ride_message('${b1}', 'Third')`);
assert.equal((await out(DRIVER, 'NEW_MESSAGE')).length, 1);
for (const s of ['email', 'rides', 'chat']) await set(DRIVER, s, true);
await fails(set(DRIVER, 'user_id', true), /VALIDATION_ERROR/);
ok('choices decide about optional notices; money, cancellations and account decisions are always sent; chat text never leaves the website');

// --- Sending
await clear();
await call(DRIVER, `public.respond_ride_booking('${b3}', true)`);
const service = async (expr, params) => { await db.exec('SET ROLE service_role'); try { return (await db.query(`SELECT ${expr} AS r`, params)).rows.map((x) => x.r); } finally { await db.exec('RESET ROLE'); } };
const jobs = await service('public.claim_ride_deliveries(20)');
assert.deepEqual(jobs.map((j) => j.channel).sort(), ['email', 'push']);
const mail = jobs.find((j) => j.channel === 'email'), push = jobs.find((j) => j.channel === 'push');
assert.deepEqual([mail.name, mail.facts.driver, mail.facts.total_paise, mail.device], ['Test', false, 0, null]);
assert.match(mail.facts.departure, / IST$/);
assert.doesNotMatch(JSON.stringify(jobs), /Benz|Pickup|Vijayawada|99999|example\.com/, 'no place, phone number or address');
assert.equal(push.device.endpoint, 'https://fcm.googleapis.com/fcm/send/phone');
assert.equal((await service('public.claim_ride_deliveries(20)')).length, 0, 'nobody takes the same message twice');
await service(`public.finish_ride_delivery('${mail.id}', 'retry', 'HTTP_500')`);
const one = async (id) => (await root('SELECT * FROM public.ride_deliveries WHERE id = $1', [id]))[0];
assert.deepEqual([(await one(mail.id)).status, (await one(mail.id)).error], ['pending', 'HTTP_500']);
for (let i = 0; i < 4; i++) { await root(`UPDATE public.ride_deliveries SET next_try_at = now() - interval '1 minute' WHERE id = $1`, [mail.id]); await service('public.claim_ride_deliveries(20)'); await service(`public.finish_ride_delivery('${mail.id}', 'retry', 'HTTP_500')`); }
assert.equal((await one(mail.id)).status, 'failed', 'after five tries');
await fails(call(BALA, `public.retry_ride_delivery('${mail.id}')`), /FORBIDDEN_ROLE/);
await call(ADMIN, `public.retry_ride_delivery('${mail.id}')`);
await service('public.claim_ride_deliveries(20)');
await service(`public.finish_ride_delivery('${mail.id}', 'sent', NULL, '<id@brevo>')`);
await service(`public.finish_ride_delivery('${mail.id}', 'failed', 'late')`);
assert.deepEqual([(await one(mail.id)).status, (await one(mail.id)).outcome], ['sent', null], 'accepted is not yet delivered');
assert.equal((await service('public.claim_ride_email_checks()')).length, 0);
await root(`UPDATE public.ride_deliveries SET outcome_check_at = now() WHERE id = $1`, [mail.id]);
assert.equal((await service('public.claim_ride_email_checks()'))[0].message_id, '<id@brevo>');
await service(`public.set_ride_email_outcome('${mail.id}', 'delivered')`);
await service(`public.finish_ride_delivery('${push.id}', 'gone')`);
assert.deepEqual([(await one(push.id)).status, (await one(push.id)).error, (await call(BALA, 'public.get_my_ride_notice_settings()')).devices.length], ['skipped', 'DEVICE_GONE', 0]);
await call(ANITA, `public.advance_ride_booking('${b1}', 'DRIVER_ARRIVING')`).catch(() => {});
await clear(); await root(`SELECT private.ride_notify('${ANITA}', 'NEW_MESSAGE', 'New message', 'x wrote', '/customer/ridemate/messages', 'read-test')`);
await call(ANITA, 'public.mark_all_ride_notices_read()');
assert.equal((await service('public.claim_ride_deliveries(20)')).length, 0);
assert.deepEqual(await out(ANITA, 'NEW_MESSAGE'), ['push:skipped:ALREADY_READ']);
await root(`INSERT INTO public.ride_deliveries (notice_id, user_id, event_type, channel) SELECT id, user_id, event_type, 'email' FROM public.ride_notifications n WHERE NOT EXISTS (SELECT 1 FROM public.ride_deliveries d WHERE d.notice_id = n.id AND d.channel = 'email') LIMIT 1`);
await root(`INSERT INTO public.ride_notifications (user_id, event_type, title, body) SELECT '${CHARU}', 'BOOKING_REJECTED', 't', 'b' FROM generate_series(1, 160)`);
const full = await out(CHARU, 'BOOKING_REJECTED');
assert.deepEqual([full.filter((x) => x === 'email:pending').length <= 150, full.includes('email:skipped:DAILY_LIMIT')], [true, true]);
await root(`SELECT private.ride_notify('${CHARU}', 'PAYMENT_DUE', 'Pay', 'b', NULL, 'essential-test')`);
assert.deepEqual(await out(CHARU, 'PAYMENT_DUE'), ['email:pending'], 'essential messages have no such limit');
await root(`DELETE FROM public.ride_notifications WHERE user_id = '${CHARU}'`);
assert.deepEqual([await service(`public.save_ride_push_key('${'A'.repeat(87)}', '${'b'.repeat(43)}')`), await service(`public.save_ride_push_key('${'C'.repeat(87)}', '${'d'.repeat(43)}')`)], [[true], [false]], 'the key pair is made once');
assert.equal((await service('public.get_ride_push_key()'))[0].private, 'b'.repeat(43));
assert.equal((await call(ANITA, 'public.get_my_ride_notice_settings()')).push_key, 'A'.repeat(87));
ok('every message is claimed once, tried five times, counted honestly, and a failing notice never stops a booking');

// --- Reminders
await clear();
const steps = async (...names) => { const r = {}; for (const s of names) r[s] = (await root(`SELECT private.ride_reminder_step('${s}') AS n`))[0].n; return r; };
const move = (id, expr) => root(`UPDATE public.rides SET departure_at = now() + interval '${expr}' WHERE id = '${id}'`);
await root(`UPDATE public.ride_bookings SET created_at = now() - interval '3 hours'`); await root(`UPDATE public.rides SET created_at = now() - interval '5 hours'`);
await move(r1, '20 hours');
assert.deepEqual(await steps('ride_tomorrow', 'ride_soon'), { ride_tomorrow: 3, ride_soon: 0 }); // two passengers and the driver once
assert.deepEqual(await steps('ride_tomorrow'), { ride_tomorrow: 0 });
await move(r1, '70 minutes');
assert.deepEqual(await steps('ride_soon'), { ride_soon: 3 }); assert.deepEqual(await steps('ride_soon'), { ride_soon: 0 });
assert.match((await notices(ANITA, 'RIDE_SOON'))[0].body, /\d\d \w{3}, \d\d:\d\d [ap]m IST/);
const r2 = await ride(40), b4 = await book(CHARU, r2);
assert.deepEqual(await steps('response_waiting', 'request_ending'), { response_waiting: 0, request_ending: 0 });
await root(`UPDATE public.ride_bookings SET created_at = now() - interval '2 hours' WHERE id = '${b4}'`);
assert.deepEqual(await steps('response_waiting', 'request_ending'), { response_waiting: 1, request_ending: 0 });
await root(`UPDATE public.ride_bookings SET expires_at = now() + interval '1 hour' WHERE id = '${b4}'`);
assert.deepEqual(await steps('response_waiting', 'request_ending'), { response_waiting: 1, request_ending: 1 });
assert.deepEqual(await steps('response_waiting', 'request_ending'), { response_waiting: 0, request_ending: 0 });
await root(`UPDATE public.ride_bookings SET expires_at = now() - interval '1 minute' WHERE id = '${b4}'`); await root('SELECT public.expire_outdated_rides()');
assert.equal((await notices(CHARU, 'BOOKING_EXPIRED'))[0].title, 'No answer from the driver');
const NEW = id(6);
await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [NEW, 'new@example.com']);
await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'New Person', '9876543210') ON CONFLICT (id) DO UPDATE SET phone = EXCLUDED.phone`, [NEW]);
await call(NEW, `public.register_ride_member('New Person', 'v1', true, true)`);
assert.deepEqual(await steps('verification'), { verification: 0 });
await root(`UPDATE public.ride_members SET created_at = now() - interval '3 days' WHERE user_id = '${NEW}'`);
assert.deepEqual([await steps('verification'), await steps('verification')], [{ verification: 1 }, { verification: 0 }]);
await clear(); await root(`UPDATE public.ride_notifications SET is_read = true`);
const old = (await root(`INSERT INTO public.ride_notifications (user_id, event_type, title, body, created_at) VALUES ('${ANITA}', 'BOOKING_CANCELLED', 't', 'b', now() - interval '2 days'), ('${BALA}', 'BOOKING_CANCELLED', 't', 'b', now() - interval '2 days') RETURNING id`));
await root(`UPDATE public.ride_deliveries SET status = 'sent' WHERE notice_id = '${old[1].id}'`);
assert.deepEqual([await steps('unread'), await steps('unread')], [{ unread: 1 }, { unread: 0 }], 'only for the member whom no e-mail has reached');
assert.deepEqual([(await notices(ANITA, 'UNREAD_REMINDER'))[0].is_read, await out(ANITA, 'UNREAD_REMINDER')], [true, ['email:pending']]);
const run = (await root('SELECT private.run_ride_reminders() AS r'))[0].r;
assert.deepEqual([run.errors, 'ride_soon' in run.counts], [{}, true]);
await root(`ALTER FUNCTION private.ride_clock(timestamptz) RENAME TO ride_clock_off`); await move(r1, '80 minutes');
assert.match((await root('SELECT private.run_ride_reminders() AS r'))[0].r.errors.ride_soon, /ride_clock/);
await root(`ALTER FUNCTION private.ride_clock_off(timestamptz) RENAME TO ride_clock`);
assert.equal((await call(ADMIN, 'public.get_ride_communication()')).runs[0].errors.ride_soon.length > 5, true);
ok('reminders go out once, in Indian time, and a failed step is on record');

// --- Driver did not come
await move(r1, '300 hours');
const r3 = await ride(5), b5 = await book(CHARU, r3);
await call(DRIVER, `public.respond_ride_booking('${b5}', true)`);
await fails(call(CHARU, `public.report_driver_absent('${b5}')`), /INVALID_STATUS/);
await root(`UPDATE public.rides SET departure_at = now() - interval '40 minutes' WHERE id = '${r3}'`);
await fails(call(DRIVER, `public.report_driver_absent('${b5}')`), /FORBIDDEN/);
await fails(call(ANITA, `public.report_driver_absent('${b5}')`), /NOT_FOUND|FORBIDDEN/);
assert.match((await call(CHARU, `public.report_driver_absent('${b5}')`)).report_reference, /./);
assert.deepEqual([(await root(`SELECT status FROM public.ride_bookings WHERE id = '${b5}'`))[0].status, (await notices(DRIVER, 'DRIVER_ABSENT')).length], ['CANCELLED_BY_DRIVER', 1]);
await call(DRIVER, `public.open_ride_dispute('${b5}', 'I was there and waited for 30 minutes')`);
ok('a passenger can say that the driver did not come, and the driver can question it');

// --- Unpaid rides
await clear();
async function finished(who, days) {
  const r = await ride(50 + n, { paise: 10000, instant: true }), b = await book(who, r);
  await root(`UPDATE public.ride_bookings SET status = 'COMPLETED', completed_at = now() - interval '${days} days' WHERE id = '${b}'`);
  await root(`UPDATE public.ride_bookings SET completed_at = now() - interval '${days} days' WHERE id = '${b}'`);
  await root(`UPDATE public.rides SET status = 'COMPLETED' WHERE id = '${r}'`);
  return b;
}
const u1 = await finished(BALA, 10), u2 = await finished(BALA, 9);
assert.deepEqual([(await call(BALA, 'public.get_my_ride_counts()')).unpaid, (await call(BALA, 'public.get_my_ride_counts()')).booking_paused], [2, false]);
const r4 = await ride(100, { paise: 10000 });
const free = await ride(120);
await call(BALA, `public.cancel_ride_booking('${await book(BALA, r4)}', 'only trying')`); // the rule starts switched off
await fails(call(BALA, 'public.set_ride_communication(NULL, NULL, NULL, 2, 7)'), /FORBIDDEN_ROLE/);
await call(ADMIN, 'public.set_ride_communication(NULL, NULL, NULL, 2, 7)');
assert.equal((await call(BALA, 'public.get_my_ride_counts()')).booking_paused, true);
await fails(book(BALA, r4), /UNPAID_RIDES: You have 2 ride/);
await call(BALA, `public.cancel_ride_booking('${await book(BALA, free)}', 'only trying')`); // free rides stay open
const unpaid = (await as(ADMIN, 'SELECT public.get_ride_unpaid() AS r')).map((x) => x.r);
assert.deepEqual([unpaid.length, unpaid[0].member_unpaid, unpaid[0].test], [2, 2, false]);
await call(BALA, `public.open_ride_dispute('${u1}', 'The amount is not what we agreed')`);
await call(BALA, `public.cancel_ride_booking('${await book(BALA, r4)}', 'only trying')`); // a questioned booking does not count
await root(`INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, state, gateway_order_id, mode) SELECT b.id, b.passenger_id, r.rider_id, 12200, 'ready', 'order_u2', 'live' FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = '${u2}'`);
assert.deepEqual([await service(`public.note_ride_payment_failed('order_u2')`), await service(`public.note_ride_payment_failed('order_u2')`), await service(`public.note_ride_payment_failed('order_other')`)], [[true], [false], [false]]);
assert.deepEqual(await out(BALA, 'PAYMENT_FAILED'), ['email:pending']);
await call(ADMIN, 'public.set_ride_communication(NULL, NULL, NULL, 0, 7)');
ok('unpaid rides are visible; the limit is off by default, never touches free rides, and ends with the payment or a question');

// --- Announcements
const say = (kind, title, who = ADMIN, link = null) => call(who, 'public.send_ride_announcement($1, $2, $3, $4, $5)', [kind, 'everyone', title, 'A short text for the test', link]);
await fails(say('service', 'Hello', BALA), /FORBIDDEN_ROLE/);
await fails(say('service', 'Hello', ADMIN, 'https://evil.example'), /VALIDATION_ERROR/); await fails(say('service', 'Hello', ADMIN, '//evil.example'), /VALIDATION_ERROR/);
const service1 = await say('service', 'New meeting point');
assert.equal(service1.recipients, 5);
assert.deepEqual((await root(`SELECT DISTINCT channel FROM public.ride_deliveries WHERE event_type IN ('ANNOUNCEMENT', 'PROMOTION')`)).map((x) => x.channel), ['push'], 'never a mass e-mail');
assert.equal((await say('promotion', 'Invite a friend')).recipients, 0, 'nobody gets promotions without asking');
await set(CHARU, 'promotions', true);
assert.equal((await say('promotion', 'Invite a friend')).recipients, 1);
await set(CHARU, 'promotions', false);
assert.equal((await say('promotion', 'Invite a friend')).recipients, 0);
await fails(say('promotion', 'Fourth this week'), /RATE_LIMITED/);
assert.equal(await call(ADMIN, `public.withdraw_ride_announcement('${service1.id}')`), 5);
ok('announcements need a Super Admin; promotions reach only members who asked for them');

// --- Invitations
const link = await call(DRIVER, 'public.get_my_ride_invite()');
assert.deepEqual([link.code.length, link.joined, link.communities], [10, 0, []]);
assert.equal((await call(DRIVER, 'public.get_my_ride_invite()')).code, link.code);
assert.equal(await call(DRIVER, 'public.use_ride_invite($1)', [link.code]), false, 'not for yourself');
assert.equal(await call(NEW, 'public.use_ride_invite($1)', [link.code]), false, 'only on the day of joining');
await root(`UPDATE public.ride_members SET created_at = now() WHERE user_id = '${NEW}'`);
assert.deepEqual([await call(NEW, 'public.use_ride_invite($1)', [link.code]), await call(NEW, 'public.use_ride_invite($1)', [link.code]), await call(NEW, `public.use_ride_invite('nonsense')`)], [true, false, false]);
assert.deepEqual((await call(DRIVER, 'public.get_my_ride_invite()')), { code: link.code, joined: 1, communities: [] });
ok('an invitation counts once, only for a new member, and shows no names');

// --- Codes by SMS
const start = () => service(`public.start_ride_phone_code('${NEW}')`);
await fails(start(), /SMS_OFF/);
await call(ADMIN, 'public.set_ride_communication(NULL, NULL, true, NULL, NULL)');
const [sms] = await start();
assert.deepEqual([sms.phone, /^\d{6}$/.test(sms.code)], ['9876543210', true]);
assert.equal((await root(`SELECT count(*)::int AS n FROM private.ride_phone_codes c WHERE c::text LIKE '%${sms.code}%'`))[0].n, 0, 'only a hash is stored');
await fails(start(), /RATE_LIMITED/);
const confirm = (code) => call(NEW, 'public.confirm_ride_phone_code($1)', [code]);
const verified = async () => Boolean((await root(`SELECT phone_verified_at FROM public.ride_members WHERE user_id = '${NEW}'`))[0].phone_verified_at);
const wrong = sms.code === '000000' ? '111111' : '000000';
for (let i = 0; i < 5; i++) assert.equal((await confirm(wrong)).confirmed, false);
assert.deepEqual([await confirm(sms.code), await verified()], [{ confirmed: false, ended: true }, false], 'five wrong tries end the code');
await root(`UPDATE private.ride_phone_codes SET last_sent_at = now() - interval '2 minutes'`);
const [again] = await start();
await root(`UPDATE public.profiles SET phone = '9876500000' WHERE id = '${NEW}'`);
assert.equal((await confirm(again.code)).confirmed, false, 'not for a number that changed');
await root(`UPDATE public.profiles SET phone = '9876543210' WHERE id = '${NEW}'`);
assert.deepEqual([await confirm(again.code), await verified()], [{ confirmed: true }, true]);
assert.equal((await confirm(again.code)).confirmed, false, 'a code works once');
ok('a phone number counts as confirmed only with the right code');

const board = await call(ADMIN, 'public.get_ride_communication()');
assert.deepEqual([board.super, board.sms, board.members.all, board.announcements.length, board.unpaid.rides], [true, true, 5, 4, 1]);
assert.equal(Object.values(board.counts).reduce((a, b) => a + b, 0), (await root('SELECT count(*)::int AS n FROM public.ride_deliveries'))[0].n, 'the numbers are the rows');
assert.ok((await as(ADMIN, `SELECT public.get_ride_deliveries('email', NULL, 0) AS r`)).length > 0);
await fails(call(BALA, 'public.get_ride_communication()'), /FORBIDDEN_ROLE/);
const test = await call(ADMIN, 'public.send_ride_test_notice()');
assert.deepEqual(test, { email: true, devices: 0 });
ok('the administrator sees real numbers and can send a test to themselves');
console.log('ALL RIDEMATE COMMUNICATION TESTS PASSED');
await db.close();
