// Rights of a member: a copy of the own data without anybody else's, and a deletion that keeps what has to stay.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [DRIVER, RIDER, BOSS, REVIEWER] = [1, 2, 3, 4].map(id);
const NAMES = { [DRIVER]: 'Dev Driver', [RIDER]: 'Rita Rider', [BOSS]: 'Bea Boss', [REVIEWER]: 'Ravi Reviewer' };
const root = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await root(sql, params))[0] ?? {})[0];
let claims = '';
async function call(user, expr) {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET request.jwt.claims = '${claims}'; SET ROLE authenticated;`);
  try { return (await db.query(`SELECT ${expr} AS r`)).rows[0].r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = ''; SET request.jwt.claims = '';"); }
}
const ok = (m) => console.log(`PASS: ${m}`);

await db.exec('SET session_replication_role = replica;'); // the state is written directly; how it comes about is tested elsewhere
for (const [i, u] of [DRIVER, RIDER, BOSS, REVIEWER].entries()) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${NAMES[u].split(' ')[0].toLowerCase()}@example.com`]);
  await root('INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [u, NAMES[u], `900000000${i}`]);
  await root('INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role', [u, [BOSS, REVIEWER].includes(u) ? 'admin' : 'customer']);
  await root(`INSERT INTO public.ride_members (user_id, display_name, legal_name, date_of_birth, city, state, verified_phone, membership_status, terms_accepted_at, terms_version, privacy_consent_at)
    VALUES ($1, $2, $3, '1995-05-05', 'Guntur', 'Andhra Pradesh', $4, 'active', now(), 'v1', now())`, [u, NAMES[u].split(' ')[0], NAMES[u], `900000000${i}`]);
}
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true), ($2, false)', [BOSS, REVIEWER]);
const sealed = `enc:v1:${'A'.repeat(16)}:${'B'.repeat(40)}`;
const car = await val(`INSERT INTO public.ride_vehicles (owner_id, vehicle_type, manufacturer, model, registration_number, vehicle_colour, fuel_type, registered_seating_capacity, verification_status) VALUES ($1, 'sedan', 'Test', 'Car', 'AP39CD5678', 'White', 'Petrol', 5, 'approved') RETURNING id`, [DRIVER]);
await root(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, status, doc_number, doc_number_hint, doc_number_hash, content_hash) VALUES ($1, 'driving_licence', 'folder/licence.jpg', 'dev-licence.jpg', 'image/jpeg', 10, 'approved', $2, '•••2345', 'mark', 'print')`, [DRIVER, sealed]);
await root("INSERT INTO public.ride_payout_accounts (user_id, account_name, upi_id, upi_hint) VALUES ($1, 'Dev', $2, 'de•••@okbank')", [DRIVER, sealed]);
await root("INSERT INTO public.ride_emergency_contacts (user_id, name, phone) VALUES ($1, 'Mother of Dev', '9111111111')", [DRIVER]);
const ride = await val(`INSERT INTO public.rides (rider_id, vehicle_id, pickup_name, pickup_address, pickup_lat, pickup_lon, destination_name, destination_address, destination_lat, destination_lon, departure_at, estimated_arrival_at, seats_offered, status)
  VALUES ($1, $2, 'Test A', 'Test A', 16.5, 80.6, 'Test B', 'Test B', 17.3, 78.4, now() - interval '40 days', now() - interval '39 days', 3, 'COMPLETED') RETURNING id`, [DRIVER, car]);
const booking = await val(`INSERT INTO public.ride_bookings (ride_id, passenger_id, seats, status, idempotency_key, pickup_name, pickup_lat, pickup_lon, drop_name, drop_lat, drop_lon, from_fraction, to_fraction, expires_at)
  VALUES ($1, $2, 1, 'CONFIRMED', gen_random_uuid(), 'Test A', 16.5, 80.6, 'Test B', 17.3, 78.4, 0, 1, now()) RETURNING id`, [ride, RIDER]);
await root("INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES ($1, $2, 'secret word of Rita'), ($1, $3, 'secret word of Dev')", [booking, RIDER, DRIVER]);
await root("INSERT INTO public.ride_payments (booking_id, passenger_id, driver_id, amount_paise, state, gateway_payment_id, payout_utr) VALUES ($1, $2, $3, 1000, 'payout_due', 'pay_test', 'UTR123')", [booking, RIDER, DRIVER]);
await root("INSERT INTO public.ride_safety_reports (reporter_id, reported_id, booking_id, category, details) VALUES ($1, $2, $3, 'other', 'he drove too fast')", [RIDER, DRIVER, booking]);
await db.exec('SET session_replication_role = origin;');

// 1. The copy
const mine = await call(DRIVER, 'public.export_my_ride_data()');
const text = JSON.stringify(mine);
assert.deepEqual([mine.account.email, mine.membership.legal_name, mine.emergency_contacts[0].name, mine.vehicles[0].registration_number, mine.messages_sent[0].text, mine.payments[0].as], ['dev@example.com', 'Dev Driver', 'Mother of Dev', 'AP39CD5678', 'secret word of Dev', 'driver']);
assert.doesNotMatch(text, /Rita|9000000001|enc:v|UTR123|drove too fast|licence\.jpg|pay_test/);
const hers = await call(RIDER, 'public.export_my_ride_data()');
assert.doesNotMatch(JSON.stringify(hers), /Dev Driver|9000000000|secret word of Dev|AP39CD5678/);
claims = JSON.stringify({ aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 3600 }] });
await assert.rejects(call(DRIVER, 'public.export_my_ride_data()'), /CONFIRM_IDENTITY/);
await assert.rejects(call(BOSS, `public.erase_ride_member('${DRIVER}', 'request 12', true)`).then((r) => { if (r.blocks.length) throw new Error('blocked first'); }), /blocked first|CONFIRM_IDENTITY/);
claims = '';
ok('the copy holds the own data, nothing of the other person, no sealed value, no bank reference, and asks who is there');

// 2. What stops a deletion
const erase = (who, really = true, by = BOSS) => call(by, `public.erase_ride_member('${who}', 'request YR-12', ${really})`);
for (const by of [DRIVER, REVIEWER]) await assert.rejects(erase(DRIVER, true, by), /FORBIDDEN/);
await assert.rejects(erase(id(9)), /NOT_FOUND/);
assert.deepEqual((await erase(BOSS)).blocks, ['staff']);
assert.deepEqual((await erase(DRIVER)).blocks, ['ride', 'payment', 'case']);
await db.exec(`SET session_replication_role = replica; UPDATE public.ride_bookings SET status = 'COMPLETED'; UPDATE public.ride_payments SET state = 'payout_done'; UPDATE public.ride_safety_reports SET status = 'RESOLVED'; UPDATE public.ride_members SET membership_status = 'suspended' WHERE user_id = '${DRIVER}'; SET session_replication_role = origin;`);
assert.deepEqual((await erase(DRIVER)).blocks, ['decision']);
await db.exec(`SET session_replication_role = replica; UPDATE public.ride_members SET membership_status = 'active' WHERE user_id = '${DRIVER}'; INSERT INTO public.ride_safety_reports (reporter_id, category, details) VALUES ('${DRIVER}', 'other', 'Delete my data'); SET session_replication_role = origin;`);
const plan = await erase(DRIVER, false);
assert.deepEqual([plan.done, plan.blocks, plan.files, Boolean(plan.name_kept_until)], [false, [], 1, true]);
assert.equal(await val('SELECT count(*)::int FROM public.ride_emergency_contacts'), 1, 'looking changes nothing');
ok('an open ride, payment, complaint or suspension stops it, the request itself does not, and looking changes nothing');

// 3. The deletion with a ride in the last year
claims = JSON.stringify({ aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 3600 }] });
await assert.rejects(erase(DRIVER), /CONFIRM_IDENTITY/);
claims = '';
assert.equal((await erase(DRIVER)).done, true);
const member = () => root('SELECT display_name, legal_name, verified_phone, city, membership_status FROM public.ride_members WHERE user_id = $1', [DRIVER]);
assert.deepEqual(await member(), [{ display_name: 'Former member', legal_name: 'Dev Driver', verified_phone: '9000000000', city: null, membership_status: 'deactivated' }]);
assert.deepEqual(await root('SELECT doc_number, doc_number_hint, doc_number_hash, content_hash, file_name FROM public.ride_documents'), [{ doc_number: null, doc_number_hint: null, doc_number_hash: null, content_hash: null, file_name: 'deleted' }]);
for (const t of ['ride_payout_accounts', 'ride_emergency_contacts', 'ride_push_devices', 'ride_invite_links']) assert.equal(await val(`SELECT count(*)::int FROM public.${t} WHERE user_id = '${DRIVER}'`), 0, t);
for (const t of ['rides', 'ride_bookings', 'ride_payments', 'ride_messages']) assert.ok(await val(`SELECT count(*)::int FROM public.${t}`) > 0, t);
assert.deepEqual(await root("SELECT actor_id, reason, item FROM public.ride_verification_audit WHERE action = 'ERASE_MEMBER_DATA'"), [{ actor_id: BOSS, reason: 'request YR-12', item: 'partly' }]);
// The picture goes through the storage API in the next night, although the general clean-up is off.
assert.equal(await val('SELECT cleanup_enabled FROM public.ride_feature_flags'), false);
assert.deepEqual(await val('SELECT public.claim_ride_files()'), ['folder/licence.jpg']);
await root("SELECT public.mark_ride_files_deleted(ARRAY['folder/licence.jpg'])");
assert.deepEqual([await val('SELECT public.claim_ride_files()'), await val('SELECT file_deleted_at IS NOT NULL FROM public.ride_documents')], [[], true]);
ok('papers, contacts, UPI ID and picture go; name, phone and plate stay while a ride is younger than a year; records stay; it is written down');

// 4. A year later
await db.exec("SET session_replication_role = replica; UPDATE public.rides SET departure_at = departure_at - interval '1 year'; SET session_replication_role = origin;");
assert.equal((await erase(DRIVER)).name_kept_until, null);
assert.deepEqual([(await member())[0].legal_name, (await member())[0].verified_phone, await val('SELECT registration_number FROM public.ride_vehicles')], [null, null, 'DELETED']);
assert.equal((await member())[0].display_name, 'Former member');
ok('a year after the last ride the name, the phone and the number plate go too');
await db.close();
