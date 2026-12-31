// Tries to get at other people's things with real sign-ins over the real address of the backend: every admin function, every RideMate table,
// documents, bookings, chats, positions, prices, suspended accounts and the audit log.
//   Start as described in browser_journey.mjs, after load.mjs has filled the tables, then: node supabase/tests/private/security_probe.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { memberPapers } from '../ridemate_bootstrap.mjs';
import { ANON_KEY, GATEWAY, accept, admin, person, sql } from './world.mjs';

const ok = (m) => console.log(`PASS: ${m}`);
const rows = (q) => sql(q).split('\n').filter(Boolean);
const [eve, held, plainAdmin] = await Promise.all([person('Eve Probe'), person('Hold Probe'), person('Desk Probe', 'admin')]);
for (const p of [eve, held]) {
  await accept(p, 'join');
  sql(`INSERT INTO public.ride_members (user_id, display_name, membership_status, identity_verification_status, adult_verified_at, terms_accepted_at, terms_version, privacy_consent_at) VALUES ('${p.id}', '${p.name.split(' ')[0]}', 'active', 'approved', now(), now(), 'v1', now())`);
  sql(memberPapers(p.id));
}
const nobody = createClient(GATEWAY, ANON_KEY, { auth: { persistSession: false } });

// 1. Every function that belongs to reviewers, with an argument that would work
const value = (type) => ({ uuid: randomUUID(), integer: 1, numeric: 1, boolean: true, date: '2027-01-01', jsonb: {}, 'text[]': ['kerala'], 'uuid[]': [randomUUID()] }[type] ?? 'general');
const functions = rows(`SELECT p.proname || '|' || p.oid || '|' || pg_get_function_identity_arguments(p.oid) || '|' || (p.prosrc ~ 'require_ride_admin|require_ride_super|is_ride_admin') || '|' || has_function_privilege('anon', p.oid, 'execute')
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname ~ 'ride|geo_' AND has_function_privilege('authenticated', p.oid, 'execute') ORDER BY 1`)
  .map((l) => { const [name, , args, forAdmin, open] = l.split('|'); return { name, args: Object.fromEntries(args.split(', ').filter(Boolean).map((a) => { const [n, ...t] = a.split(' '); return [n, value(t.join(' '))]; })), forAdmin: forAdmin === 'true', open: open === 'true' }; });
const flagsBefore = sql('SELECT md5(f::text) FROM public.ride_feature_flags f'), auditBefore = sql('SELECT count(*) FROM public.ride_admin_audit');
const forAdmins = functions.filter((f) => f.forAdmin);
assert.ok(forAdmins.length > 50);
for (const f of forAdmins) for (const [who, client] of [['a member', eve.client], ['a ticket admin who is no reviewer', plainAdmin.client]]) {
  const { data, error } = await client.rpc(f.name, f.args);
  assert.ok(error && /FORBIDDEN|permission denied|not allowed|reviewer/i.test(error.message), `${f.name} answered ${who}: ${JSON.stringify(data)?.slice(0, 200)} ${error?.message}`);
}
assert.deepEqual([sql('SELECT md5(f::text) FROM public.ride_feature_flags f'), sql('SELECT count(*) FROM public.ride_admin_audit')], [flagsBefore, auditBefore]);
ok(`${forAdmins.length} reviewer functions refuse a member and a ticket admin, and change nothing`);
const open = functions.filter((f) => f.open).map((f) => f.name);
for (const f of functions.filter((x) => !x.open)) { const { error } = await nobody.rpc(f.name, f.args); assert.ok(error, `${f.name} answered without sign-in`); }
ok(`without sign-in all ${functions.length - open.length} are closed; open on purpose: ${open.join(', ')}`);

// 2. Every table, read and written directly
const tables = rows("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname ~ '^ride|^geo' ORDER BY 1");
const seen = [];
for (const t of tables) {
  const { data } = await eve.client.from(t).select('*').limit(1000);
  if (data?.length) seen.push([t, data]);
  assert.ok((await nobody.from(t).select('*').limit(1)).error, `${t} is open without sign-in`);
  const column = sql(`SELECT attname FROM pg_attribute WHERE attrelid = 'public.${t}'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum LIMIT 1`);
  const gone = await eve.client.from(t).delete().not(column, 'is', null).select();
  assert.ok(gone.error || gone.data.every((r) => Object.values(r).includes(eve.id)), `${t}: a member deleted rows of others`);
}
const people = new Set(rows('SELECT user_id FROM public.ride_members'));
for (const [t, data] of seen) for (const r of data) for (const [k, v] of Object.entries(r)) if (typeof v === 'string' && v !== eve.id && people.has(v)) assert.fail(`${t}.${k} shows another member`);
ok(`${tables.length} tables: nothing without sign-in, nothing of other members, nothing to delete (a member can read directly: ${seen.map(([t]) => t).join(', ') || 'nothing'})`);
for (const [t, change] of [['ride_members', { membership_status: 'active', is_driver_verified: true }], ['ride_vehicles', { verification_status: 'approved' }], ['ride_bookings', { status: 'COMPLETED' }], ['rides', { contribution_paise: 1 }], ['ride_payments', { state: 'payout_due' }], ['ride_reviewers', { is_super_admin: true }], ['ride_feature_flags', { payments_enabled: true }]]) {
  const r = await eve.client.from(t).update(change).not('created_at', 'is', null).select();
  assert.ok(r.error || !r.data.length, `${t} can be changed directly`);
}
assert.ok((await eve.client.from('ride_reviewers').insert({ user_id: eve.id })).error);
assert.ok((await eve.client.from('user_roles').update({ role: 'admin' }).eq('user_id', eve.id).select()).data?.length !== 1);
assert.equal(sql(`SELECT role FROM public.user_roles WHERE user_id = '${eve.id}'`), 'customer');
ok('nobody makes themselves a reviewer, an admin or a checked driver, nor changes a price, a payment or a setting');

// 3. A booking, its chat and its position, of two other people
const [booking, ride, passenger] = sql("SELECT b.id, b.ride_id, b.passenger_id FROM public.ride_bookings b WHERE b.status = 'CONFIRMED' LIMIT 1").split('|');
sql(`INSERT INTO public.ride_live_locations (ride_id, lat, lon, accuracy_meters) VALUES ('${ride}', 16.5, 80.6, 9) ON CONFLICT DO NOTHING`);
const attempts = {
  cancel_ride_booking: { p_booking_id: booking, p_reason: 'not mine' }, respond_ride_booking: { p_booking_id: booking, p_accept: false, p_reason: 'not mine' }, advance_ride_booking: { p_booking_id: booking, p_status: 'DRIVER_ARRIVED' },
  issue_ride_start_code: { p_booking_id: booking }, verify_ride_start_code: { p_booking_id: booking, p_code: '000000' }, send_ride_message: { p_booking_id: booking, p_body: 'hello' }, get_ride_booking_payment: { p_booking_id: booking },
  create_ride_trip_share: { p_booking_id: booking }, open_ride_dispute: { p_booking_id: booking, p_details: 'this is not my booking' }, submit_ride_review: { p_booking_id: booking, p_rating: 1, p_comment: 'not mine' },
  cancel_ride: { p_ride_id: ride, p_reason: 'not mine' }, update_ride_location: { p_ride_id: ride, p_lat: 1, p_lon: 1, p_accuracy_meters: 1 }, set_ride_contribution: { p_ride_id: ride, p_paise: 1 }, get_ride_for_edit: { p_ride_id: ride }, cancel_ride_series: { p_ride_id: ride, p_reason: 'not mine' },
};
const before = sql(`SELECT md5(b::text || r::text) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = '${booking}'`);
for (const [fn, args] of Object.entries(attempts)) { const r = await eve.client.rpc(fn, args); assert.ok(r.error || !r.data, `${fn} let a third member in: ${JSON.stringify(r.data)}`); }
for (const fn of ['get_ride_booking_timeline', 'get_ride_trip_shares']) { const r = await eve.client.rpc(fn, { p_booking_id: booking }); assert.ok(r.error || !(Array.isArray(r.data) ? r.data : r.data?.items ?? []).length, `${fn}: ${JSON.stringify(r.data)}`); }
await eve.client.rpc('mark_ride_messages_read', { p_booking_id: booking }); await eve.client.rpc('stop_ride_location', { p_ride_id: ride });
const mine = (await eve.client.rpc('get_my_ride_bookings', { p_as: 'passenger', p_booking_id: booking, p_offset: 0 })).data;
assert.ok(!(mine?.items ?? mine ?? []).length);
assert.equal(sql(`SELECT count(*) FROM public.ride_live_locations WHERE ride_id = '${ride}'`), '1');
assert.equal(sql(`SELECT md5(b::text || r::text) FROM public.ride_bookings b JOIN public.rides r ON r.id = b.ride_id WHERE b.id = '${booking}'`), before);
ok(`a third member fails at a foreign booking in ${Object.keys(attempts).length + 5} ways, and it stays as it was`);

// 4. Documents
const file = `${passenger}/probe-${randomUUID()}.pdf`;
assert.ifError((await admin.storage.from('ridemate-docs').upload(file, new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), { contentType: 'application/pdf' })).error);
for (const client of [eve.client, nobody]) {
  const s = client.storage.from('ridemate-docs');
  assert.ok((await s.download(file)).error); assert.ok((await s.createSignedUrl(file, 60)).error); assert.deepEqual((await s.list(passenger)).data ?? [], []);
  assert.ok((await s.upload(`${passenger}/evil.pdf`, new Blob(['x'], { type: 'application/pdf' }))).error); await s.remove([file]);
}
assert.equal((await fetch(`${GATEWAY}/storage/v1/object/public/ridemate-docs/${file}`)).ok, false);
assert.ifError((await admin.storage.from('ridemate-docs').download(file)).error);
const { data: signed } = await admin.storage.from('ridemate-docs').createSignedUrl(file, 1);
assert.equal((await fetch(signed.signedUrl)).status, 200);
await new Promise((r) => { setTimeout(r, 2200); });
assert.equal((await fetch(signed.signedUrl)).ok, false);
await admin.storage.from('ridemate-docs').remove([file]);
ok('documents: no reading, listing, link, upload or removal by others; a signed link stops when its time is over');

// 5. Text that tries to be code
for (const text of ["'; DROP TABLE public.rides; --", '<img src=x onerror=alert(1)>', '%\' OR 1=1 --']) {
  const r = await eve.client.rpc('get_ride_details', { p_ride_id: text }); assert.ok(r.error);
  await eve.client.rpc('update_ride_profile', { p_display_name: 'Eve', p_details: { bio: text } });
}
assert.ok(Number(sql('SELECT count(*) FROM public.rides')) > 0);
ok('text that looks like code stays text');

// 6. A suspended account
sql(`UPDATE public.ride_members SET membership_status = 'suspended' WHERE user_id = '${held.id}'`);
const wanted = sql("SELECT id FROM public.rides WHERE status = 'PUBLISHED' AND departure_at > now() + interval '1 day' LIMIT 1");
for (const [fn, args] of Object.entries({
  request_ride_booking: { p_ride_id: wanted, p_seats: 1, p_pickup_name: 'A', p_pickup_lat: 16.5, p_pickup_lon: 80.6, p_drop_name: 'B', p_drop_lat: 17, p_drop_lon: 81, p_note: null, p_idempotency_key: randomUUID() },
  register_ride_vehicle: { p_vehicle_type: 'sedan', p_manufacturer: 'T', p_model: 'T', p_registration_number: 'AP39ZZ0001', p_vehicle_colour: 'W', p_fuel_type: 'Petrol', p_registered_seating_capacity: 5, p_details: {} },
  get_matching_rides: { p_pickup_lat: 16.5, p_pickup_lon: 80.6, p_dest_lat: 17, p_dest_lon: 81, p_desired_departure_at: new Date(Date.now() + 864e5).toISOString(), p_required_seats: 1, p_radius_meters: 5000, p_window_minutes: 60, p_offset: 0 },
})) { const r = await held.client.rpc(fn, args); assert.ok(r.error || !(r.data?.rides ?? r.data ?? []).length, `${fn} served a suspended account: ${JSON.stringify(r.data)?.slice(0, 200)}`); }
ok('a suspended account cannot book, add a vehicle or search');

// 7. The audit log, even for the service itself
sql(`INSERT INTO public.ride_admin_audit (actor_id, action, target, details) VALUES ('${plainAdmin.id}', 'PROBE', 'probe', '{}')`);
for (const t of ['ride_admin_audit', 'ride_policy_acceptances', 'ride_verification_audit']) {
  if (sql(`SELECT count(*) FROM public.${t}`) === '0') continue;
  const column = sql(`SELECT attname FROM pg_attribute WHERE attrelid = 'public.${t}'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum LIMIT 1`);
  for (const q of [`UPDATE public.${t} SET ${t === 'ride_policy_acceptances' ? "declarations = '{}'" : `${column} = ${column}`}`, `DELETE FROM public.${t}`]) assert.throws(() => sql(`BEGIN; ${q}; ROLLBACK`), /AUDIT_LOCKED/, `${t} can be rewritten: ${q}`);
}
ok('the audit log and the record of accepted rules refuse UPDATE and DELETE, also from the owner of the database');
console.log('All probes failed to get in.');
process.exit(0);
