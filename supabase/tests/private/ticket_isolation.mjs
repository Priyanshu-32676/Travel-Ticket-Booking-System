// Train, bus and flight: what a stranger, another customer, an administrator and nobody can reach with real sign-ins. Also a third member
// on the live line of a RideMate booking. Only on this computer.  node supabase/tests/private/ticket_isolation.mjs   (after load.mjs)
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, GATEWAY, admin, person, sql } from './world.mjs';

const ok = (m) => console.log(`PASS: ${m}`);
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const rows = (q) => sql(q).split('\n').filter(Boolean);
const [owner, eve, boss] = await Promise.all([person('Owner Ticket'), person('Eve Ticket'), person('Boss Ticket', 'admin')]);
const nobody = createClient(GATEWAY, ANON_KEY, { auth: { persistSession: false } });
const ask = (o = {}) => ({ p_travel_type: 'Train', p_source: 'Vijayawada', p_destination: 'Guntur', p_journey_date: '2027-06-01', p_passengers: [{ full_name: 'Test Passenger', age: 30, gender: 'female', passenger_type: 'adult' }], ...o });
const { booking_id: booking } = await owner.rpc('create_booking', ask());

// 1. Every table that is not RideMate's
const tables = rows("SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname !~ '^ride|^geo|^spatial' ORDER BY 1");
const readable = [];
for (const t of tables) {
  assert.ok((await nobody.from(t).select('*').limit(1)).error, `${t} is open without sign-in`);
  const { data } = await eve.client.from(t).select('*').limit(1000);
  if (data?.length) readable.push(t);
  assert.ok(!JSON.stringify(data ?? []).includes(owner.id) && !JSON.stringify(data ?? []).includes(booking), `${t} shows another customer`);
  const cols = rows(`SELECT attname FROM pg_attribute WHERE attrelid = 'public.${t}'::regclass AND attnum > 0 AND NOT attisdropped`);
  assert.ok((await eve.client.from(t).insert({ [cols[0]]: crypto.randomUUID() })).error, `${t}: a customer can write directly`);
  const gone = await eve.client.from(t).delete().not(cols[0], 'is', null).select(); assert.ok(gone.error, `${t}: a customer can delete`);
  if (t !== 'profiles' && t !== 'notifications') { const c = await eve.client.from(t).update({ [cols[0]]: crypto.randomUUID() }).not(cols[0], 'is', null).select(); assert.ok(c.error || !c.data.length, `${t}: a customer can change rows`); }
}
assert.equal((await owner.client.from('bookings').select('id')).data.length, 1);
ok(`${tables.length} tables: closed without sign-in, nothing of another customer, no direct writing (another customer sees rows of: ${readable.join(', ')})`);

// 2. Every function that is not RideMate's, called by a stranger with the real booking of somebody else
const before = sql(`SELECT md5(string_agg(b::text, '' ORDER BY id)) FROM public.bookings b`);
const value = (n, t) => (t === 'uuid' ? booking : t === 'integer' || t === 'numeric' || t === 'bigint' ? 1 : t === 'boolean' ? true : t === 'date' ? '2027-06-01' : t.startsWith('timestamp') ? '2027-06-01T00:00:00Z' : t === 'jsonb' ? {} : 'x');
const fns = rows(`SELECT p.proname || '|' || pg_get_function_identity_arguments(p.oid) || '|' || (p.prosrc ~ 'is_admin') || '|' || has_function_privilege('anon', p.oid, 'execute') FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname !~ 'ride|geo|^st_|^_' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') AND has_function_privilege('authenticated', p.oid, 'execute') AND p.prorettype <> 'trigger'::regtype ORDER BY 1`)
  .map((l) => { const [name, args, staff, anon] = l.split('|'); return { name, staff: staff === 'true', anon: anon === 'true', args: Object.fromEntries(args.split(', ').filter(Boolean).map((a) => { const [n, ...t] = a.split(' '); return [n, value(n, t.join(' '))]; })) }; });
const answered = [];
for (const f of fns) {
  const r = await eve.client.rpc(f.name, f.args);
  if (!r.error && r.data !== null && !(Array.isArray(r.data) && !r.data.length)) { answered.push(f.name); assert.ok(!JSON.stringify(r.data).includes(owner.id) && !JSON.stringify(r.data).includes('Test Passenger'), `${f.name} shows another customer: ${JSON.stringify(r.data).slice(0, 200)}`); }
  if (!f.anon) assert.ok((await nobody.rpc(f.name, f.args)).error, `${f.name} answers without sign-in`);
}
assert.equal(sql(`SELECT md5(string_agg(b::text, '' ORDER BY id)) FROM public.bookings b WHERE b.customer_id <> '${eve.id}'`), before, 'a stranger changed a booking');
ok(`${fns.length} functions with the booking of somebody else: nothing shown, nothing changed (answered with own or public things: ${answered.join(', ')})`);

// 3. Files: nobody but staff reaches the store
const post = async (who, fn, body) => { const t = who ? (await who.client.auth.getSession()).data.session.access_token : ANON_KEY; const r = await fetch(`${GATEWAY}/functions/v1/${fn}`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${t}` }, body }); return { status: r.status, body: await r.text() }; };
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); f.set('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), 't.pdf'); return f; };
const count = () => Number(sql("SELECT count(*) FROM storage.objects WHERE bucket_id <> 'ridemate-docs'"));
const stored = count();
for (const [fn, fields] of Object.entries({ upload_confirmed_ticket: { booking_id: 'not-an-id', pnr_or_ref: 'x', actual_ticket_cost: '10' }, replace_confirmed_ticket: { ticket_id: 'not-an-id', reason: 'x' }, upload_agency_asset: { asset_type: 'logo' }, upload_refund_proof: { refund_id: booking } })) {
  assert.deepEqual([(await post(null, fn, form(fields))).status, (await post(eve, fn, form(fields))).status], [401, 403], fn);
  const r = await post(boss, fn, form(fields)); assert.ok(r.status >= 400 && r.status < 500, `${fn} ${r.status}`); assert.match(r.body, /^\{"error":"[A-Z_]+(: [^"]*)?"\}$/, `${fn} says too much: ${r.body}`);
}
assert.equal(count(), stored, 'a refused file stayed in the store');
ok('ticket, logo and refund files: 401 without sign-in, 403 for a customer, a plain code for staff, and no refused file stays');

// 4. Limits for requests
for (const [why, o] of Object.entries({ 'too many people': { p_passengers: Array(61).fill(ask().p_passengers[0]) }, 'a long note': { p_special_requirements: 'x'.repeat(2001) }, 'a long place': { p_source: 'x'.repeat(201) }, 'a long name': { p_passengers: [{ ...ask().p_passengers[0], full_name: 'x'.repeat(121) }] } })) await assert.rejects(eve.rpc('create_booking', ask(o)), /VALIDATION_ERROR/, why);
const many = await Promise.all(Array.from({ length: 26 }, () => eve.client.rpc('create_booking', ask())));
assert.equal(many.filter((r) => !r.error).length, 20); assert.ok(many.filter((r) => r.error).every((r) => /TOO_MANY_REQUESTS/.test(r.error.message)));
assert.equal(sql(`SELECT count(*) FROM public.bookings WHERE customer_id = '${eve.id}'`), '20');
ok('26 requests at the same moment: 20 pass, the rest are refused, others can still ask');

// 5. The third member on the live line of a RideMate booking
const [bk, ride, passenger] = sql("SELECT b.id || '|' || b.ride_id || '|' || b.passenger_id FROM public.ride_bookings b WHERE b.status IN ('CONFIRMED', 'IN_PROGRESS') LIMIT 1").split('|');
const heard = []; const channel = eve.client.channel(`ride-booking-${bk}`);
const listen = (table, filter) => channel.on('postgres_changes', { event: '*', schema: 'public', table, filter }, (e) => heard.push([table, e]));
listen('ride_messages', `booking_id=eq.${bk}`); listen('ride_live_locations', `ride_id=eq.${ride}`); listen('ride_notifications', `user_id=eq.${passenger}`);
await new Promise((done, fail) => { const t = setTimeout(() => fail(new Error('the live line did not open')), 20000); channel.subscribe((s) => { if (s === 'SUBSCRIBED') { clearTimeout(t); done(); } }); });
await pause(3000);
sql(`INSERT INTO public.ride_messages (booking_id, sender_id, body) VALUES ('${bk}', '${passenger}', 'isolation check')`);
await pause(4000);
assert.deepEqual(heard, []);
for (const [fn, args] of Object.entries({ get_ride_messages: { p_booking_id: bk }, send_ride_message: { p_booking_id: bk, p_body: 'hello' }, create_ride_trip_share: { p_booking_id: bk }, update_ride_location: { p_ride_id: ride, p_lat: 16.5, p_lon: 80.6, p_accuracy: 10 }, get_ride_location: { p_ride_id: ride } })) { const r = await eve.client.rpc(fn, args); assert.ok(r.error || !(r.data?.items ?? r.data ?? []).length, `${fn} let a third member in: ${JSON.stringify(r.data)}`); }
assert.equal(sql(`SELECT count(*) FROM public.ride_messages WHERE booking_id = '${bk}' AND body = 'isolation check'`), '1', 'the message was really sent');
sql("DELETE FROM public.ride_messages WHERE body = 'isolation check'");
ok('a third member who listens to a foreign ride hears neither chat nor position, and cannot read, write, share or send a position');
for (const p of [owner, eve, boss]) await admin.auth.admin.updateUserById(p.id, { ban_duration: '1h' });
process.exit(0);
