// Saved passengers: only their owner reads, adds and removes them, twelve at most, and they go with the account.
import assert from 'node:assert/strict';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const [ANA, BEN] = ['1', '2'].map((n) => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`);
for (const u of [ANA, BEN]) await db.query('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u.slice(0, 3)}@example.com`]);
async function as(user, sql, role = 'authenticated') {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec("RESET ROLE; SET request.jwt.claim.sub = '';"); }
}
const add = (name, age = 30, extra = '') => `INSERT INTO public.saved_passengers (full_name, age, gender${extra ? ', user_id' : ''}) VALUES ('${name}', ${age}, 'female'${extra ? `, '${extra}'` : ''}) RETURNING id`;
const refused = (p, why) => assert.rejects(p, why);

const [{ id }] = await as(ANA, add('Sample One'));
assert.equal((await as(ANA, 'SELECT * FROM public.saved_passengers')).length, 1);
assert.equal((await as(BEN, 'SELECT * FROM public.saved_passengers')).length, 0);
await as(BEN, `DELETE FROM public.saved_passengers WHERE id = '${id}'`);
assert.equal((await as(ANA, 'SELECT * FROM public.saved_passengers')).length, 1);
await refused(as('', 'SELECT * FROM public.saved_passengers', 'anon'), /permission denied/);
await refused(as(BEN, add('Sample Two', 30, ANA)), /permission denied/);
await refused(as(ANA, "UPDATE public.saved_passengers SET full_name = 'Other Name' WHERE true"), /permission denied/);
console.log('PASS: only the owner sees, adds and removes a saved passenger');
await refused(as(ANA, add(' sample one ')), /duplicate key/);
await refused(as(ANA, add('Sample <b>')), /check constraint/);
await refused(as(ANA, add('Sample Old', 121)), /check constraint/);
for (let i = 2; i <= 12; i += 1) await as(ANA, add(`Sample Person ${i}`));
await refused(as(ANA, add('Sample Thirteen')), /LIMIT_REACHED/);
await as(BEN, add('Sample One'));
console.log('PASS: names are checked, nobody is kept twice, and twelve is the limit for each customer');
await db.query('DELETE FROM auth.users WHERE id = $1', [ANA]);
assert.equal((await db.query('SELECT count(*)::int AS n FROM public.saved_passengers')).rows[0].n, 1);
console.log('PASS: deleting the account deletes the list');
