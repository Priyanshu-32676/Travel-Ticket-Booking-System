// Deleting an account: who may ask, what has to end first, what goes and what stays. Runs on a database in memory.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
// The columns and tables of Supabase Auth that a deletion touches.
const text = ['phone', 'encrypted_password', 'email_change', 'phone_change', 'confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change_token_current', 'phone_change_token', 'reauthentication_token'];
for (const c of text) await db.exec(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${c} TEXT`);
for (const c of ['banned_until', 'updated_at']) await db.exec(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${c} TIMESTAMPTZ`);
await db.exec('CREATE TABLE auth.identities (id UUID DEFAULT gen_random_uuid(), user_id UUID NOT NULL)');

const [ANA, BEN, STAFF, BOSS] = ['1', '2', '3', '4'].map((n) => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const val = async (sql, params) => Object.values((await root(sql, params))[0] ?? {})[0];
async function call(user, expr, params, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(`SELECT ${expr} AS r`, params)).rows[0].r; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = '';"); }
}
const fails = (p, re) => assert.rejects(p, re);
const ok = (m) => console.log(`PASS: ${m}`);
// Fixtures are written past the rules of the booking flow, which has its own tests.
async function plain(work) { await db.exec('SET session_replication_role = replica'); try { return await work(); } finally { await db.exec('SET session_replication_role = origin'); } }

for (const [u, name] of [[ANA, 'Ana Sample'], [BEN, 'Ben Sample'], [STAFF, 'Staff Sample'], [BOSS, 'Boss Sample']]) {
  await root("INSERT INTO auth.users (id, email, email_confirmed_at, encrypted_password) VALUES ($1, $2, now(), 'x')", [u, `${name.split(' ')[0].toLowerCase()}@example.com`]);
  await root("INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, $2, '+919999999999') ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone", [u, name]);
  await root('INSERT INTO auth.sessions (user_id) VALUES ($1)', [u]);
  await root('INSERT INTO auth.identities (user_id) VALUES ($1)', [u]);
}
for (const u of [STAFF, BOSS]) await root("INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [u]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, false), ($2, true)', [STAFF, BOSS]);

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const booking = (user, when, status, name) => plain(async () => {
  const b = await val("INSERT INTO public.bookings (customer_id, travel_type, source, destination, journey_date, passenger_count, special_requirements, status) VALUES ($1, 'Train', 'Vijayawada', 'Hyderabad', $2, 1, 'Wheelchair at the station', $3) RETURNING id", [user, when, status]);
  await root("INSERT INTO public.passengers (booking_id, full_name, age, gender, passenger_type) VALUES ($1, $2, 30, 'female', 'adult')", [b, name]);
  return b;
});
const trip = await booking(ANA, day(5), 'confirmed', 'Traveller One');
await booking(ANA, day(-40), 'cancelled', 'Traveller Two');
await booking(BEN, day(-40), 'confirmed', 'Traveller Three');
for (const u of [ANA, BEN]) await plain(() => root("INSERT INTO public.saved_passengers (user_id, full_name, age, gender) VALUES ($1, 'Saved Person', 30, 'female')", [u]));

const ask = (u, why = null) => call(u, 'public.request_account_deletion($1)', [why]);
const finish = (u, id, really = true, note = null) => call(u, 'public.finish_account_deletion($1, $2, $3)', [id, really, note]);
await fails(call('', 'public.request_account_deletion()', [], 'anon'), /permission denied/);
await fails(ask(STAFF), /FORBIDDEN_ROLE/);
await db.exec(`SET request.jwt.claims = '{"aal":"aal1","amr":[{"method":"password","timestamp":1}]}'`);
await fails(ask(ANA), /confirm that it is you/i);
await db.exec("SET request.jwt.claims = ''");
await fails(ask(ANA, 'see <b>'), /check constraint/);
assert.equal(await call(ANA, 'public.get_my_account_deletion()'), null);
const first = await ask(ANA, 'I travel less now');
assert.match(first.reference, /^DEL-[0-9A-F]{8}$/);
assert.deepEqual(first.blocks, ['trip']);
assert.equal((await ask(ANA)).id, first.id, 'asked twice, one request');
assert.equal(await call(BEN, 'public.get_my_account_deletion()'), null, 'nobody sees the request of another customer');
for (const u of [ANA, BEN]) await fails(call(u, 'public.get_account_deletions()'), /FORBIDDEN_ROLE/);
await fails(call(ANA, '(SELECT count(*) FROM public.account_deletions)'), /permission denied/);
assert.equal(await val("SELECT count(*)::int FROM public.ride_notifications WHERE user_id = $1 AND link = '/admin/account-deletions'", [BOSS]), 1);
ok('a customer asks once, after confirming who they are, and sees only the own request');

const seen = await call(STAFF, 'public.get_account_deletions()');
assert.deepEqual([seen.super, seen.rows.length, seen.rows[0].name, seen.rows[0].email, seen.rows[0].bookings], [false, 1, 'Ana Sample', 'ana@example.com', 2]);
for (const u of [ANA, STAFF]) await fails(finish(u, first.id), /FORBIDDEN/);
assert.deepEqual(await finish(BOSS, first.id), { status: 'open', blocks: ['trip'] });
assert.equal(await val('SELECT full_name FROM public.profiles WHERE id = $1', [ANA]), 'Ana Sample', 'nothing is touched while a trip is open');
assert.equal((await call(ANA, 'public.withdraw_account_deletion()')).status, 'withdrawn');
await fails(call(ANA, 'public.withdraw_account_deletion()'), /NOT_FOUND/);
await fails(finish(BOSS, first.id), /INVALID_STATE/);
const again = await ask(ANA);
await fails(finish(BOSS, again.id, false, 'no'), /VALIDATION_ERROR/);
assert.deepEqual(await finish(BOSS, again.id, false, 'Your trip starts in five days'), { status: 'refused' });
assert.equal((await call(ANA, 'public.get_my_account_deletion()')).note, 'Your trip starts in five days');
ok('an open trip stops a deletion, a request can be taken back, and a refusal has a reason');

await plain(async () => {
  await root("UPDATE public.bookings SET status = 'cancelled' WHERE id = $1", [trip]);
  const needed = (await root("SELECT column_name AS c, data_type AS t FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payments' AND is_nullable = 'NO' AND column_default IS NULL"));
  const known = { booking_id: trip, customer_id: ANA, amount: 500, utr_number: '123456789012' };
  await root(`INSERT INTO public.payments (${needed.map((r) => r.c).join(', ')}) VALUES (${needed.map((_, i) => `$${i + 1}`).join(', ')})`, needed.map((r) => known[r.c] ?? (r.t === 'uuid' ? trip : 'sample')));
});
const last = await ask(ANA, 'Please close it');
assert.deepEqual(last.blocks, []);
assert.equal((await finish(BOSS, last.id)).status, 'done');
const u = (await root('SELECT * FROM auth.users WHERE id = $1', [ANA]))[0];
assert.deepEqual([u.email, u.encrypted_password, u.banned_until > new Date(Date.now() + 9e11)], [`deleted-${ANA}@deleted.invalid`, null, true]);
const left = (table, who) => val(`SELECT count(*)::int FROM ${table} WHERE user_id = $1`, [who]);
for (const t of ['auth.sessions', 'auth.identities', 'public.saved_passengers']) assert.deepEqual([await left(t, ANA), await left(t, BEN)], [0, 1], t);
assert.equal(await left('public.notifications', ANA), 0);
assert.deepEqual((await root('SELECT full_name, phone FROM public.profiles WHERE id = $1', [ANA]))[0], { full_name: 'Deleted customer', phone: null });
assert.deepEqual((await root('SELECT full_name FROM public.passengers ORDER BY full_name')).map((p) => p.full_name), ['Traveller One', 'Traveller Three'], 'names stay only on trips that were paid for');
assert.equal(await val('SELECT count(*)::int FROM public.bookings WHERE customer_id = $1 AND special_requirements IS NULL', [ANA]), 2);
assert.equal(await val('SELECT full_name FROM public.profiles WHERE id = $1', [BEN]), 'Ben Sample');
const after = (await call(BOSS, 'public.get_account_deletions()')).rows.find((r) => r.id === last.id);
assert.deepEqual([after.status, after.email, after.reason, after.closed_by], ['done', null, null, 'Boss Sample']);
assert.equal(await val("SELECT count(*)::int FROM public.audit_logs WHERE action = 'DELETE_ACCOUNT'"), 1);
ok('the account is closed, personal data is gone, records of money stay, and nobody else is touched');
