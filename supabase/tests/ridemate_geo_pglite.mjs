// Address search limits, cache, quota and usage counts, with every migration applied.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);
const ok = (m) => console.log(`PASS: ${m}`);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const role = async (name, sql, params, user = '') => {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE ${name};`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
};
const USER = '11111111-1111-4111-8111-111111111111', ADMIN = '55555555-5555-4555-8555-555555555555';
for (const u of [USER, ADMIN]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name) VALUES ($1, 'Test') ON CONFLICT DO NOTHING`, [u]);
}
await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [ADMIN]);
await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, true)', [ADMIN]);

const begin = async (t, { user = null, visitor = 'net1', credits = 1 } = {}) =>
  (await role('service_role', `SELECT public.geo_begin('autocomplete', $1, $2, $3, $4) r`, [{ t }, user, visitor, credits]))[0].r;
const finish = async (t, payload, status = 200) => (await role('service_role', `SELECT public.geo_finish('autocomplete', $1, $2, $3) r`, [{ t }, payload, status]))[0].r;
const reset = () => root('DELETE FROM private.geo_counters');
const states = async (n, opts) => { const out = {}; for (let i = 0; i < n; i++) { const { state } = await begin(`place ${Math.random()}`, typeof opts === 'function' ? opts(i) : opts); out[state] = (out[state] || 0) + 1; } return out; };

for (const r of ['anon', 'authenticated']) {
  for (const sql of [`SELECT public.geo_begin('autocomplete', '{}', NULL, 'x', 1)`, `SELECT public.geo_finish('autocomplete', '{}', '{}', 200)`, 'SELECT * FROM private.geo_cache', 'SELECT * FROM private.geo_usage']) {
    await assert.rejects(() => role(r, sql), /permission denied/);
  }
}
await assert.rejects(() => role('authenticated', 'SELECT public.get_geo_usage()', [], USER), /FORBIDDEN_ROLE/);
ok('browsers cannot call the limiter, read the cache or poison it');

assert.equal((await begin('vijayawada')).state, 'fetch');
await finish('vijayawada', { results: [{ displayName: 'Vijayawada' }] });
const hit = await begin('vijayawada');
assert.deepEqual([hit.state, hit.payload.results[0].displayName], ['hit', 'Vijayawada']);
assert.equal((await root('SELECT key FROM private.geo_cache'))[0].key.includes('vijayawada'), false);
ok('a repeated search is answered from the cache, and the search text is not stored');

await reset();
assert.deepEqual(await states(33), { fetch: 30, limited: 3 });
const refused = await begin('vijayawada');
assert.ok(refused.state === 'limited' && refused.retry_after >= 1 && refused.retry_after <= 60, 'even cached answers are limited per minute');
assert.equal((await begin('other place', { visitor: 'net2' })).state, 'fetch');
await reset();
assert.deepEqual(await states(43, { user: USER }), { fetch: 40, limited: 3 });
await reset();
// One network with many accounts still has a ceiling.
assert.deepEqual(await states(125, (i) => ({ user: `00000000-0000-4000-8000-${String(i % 10).padStart(12, '0')}` })), { fetch: 120, limited: 5 });
ok('each visitor, each member and each network has a limit per minute');

const day = `date_trunc('day', now(), 'UTC')`;
await reset();
await root(`INSERT INTO private.geo_counters VALUES ('visitor:net1:day', ${day}, 200)`);
assert.equal((await begin('daily')).state, 'limited');
await reset();
await root(`INSERT INTO private.geo_counters VALUES ('visitors:day', ${day}, 1500)`);
assert.equal((await begin('visitor budget')).state, 'quota');
assert.equal((await begin('member budget', { user: USER })).state, 'fetch', 'visitors cannot use up the search of members');
ok('daily limits hold, and visitors have a separate share');

await reset();
await root(`INSERT INTO private.geo_counters VALUES ('all:day', ${day}, 2159)`);
await begin('warning', { user: USER });
await begin('no second warning', { user: USER });
assert.equal((await root(`SELECT count(*)::int n FROM public.ride_notifications WHERE event_type = 'GEO_USAGE_HIGH' AND user_id = $1`, [ADMIN]))[0].n, 1);
await root(`UPDATE private.geo_counters SET n = 2700 WHERE bucket = 'all:day'`);
assert.equal((await begin('too much', { user: USER })).state, 'quota');
await root(`UPDATE private.geo_cache SET expires_at = now() - interval '1 hour'`);
const stale = await begin('vijayawada', { user: USER });
assert.deepEqual([stale.state, stale.payload.results[0].displayName], ['stale', 'Vijayawada']);
ok('reviewers are warned once at 80%, spending stops at the limit, and old answers are still served');

await reset();
await finish('burst', null, 429);
assert.equal((await begin('after 429', { user: USER })).state, 'quota');
assert.equal((await finish('vijayawada', null, 500)).payload.results[0].displayName, 'Vijayawada');
await root(`UPDATE private.geo_counters SET window_start = now() - interval '1 second' WHERE bucket = 'pause'`);
assert.equal((await begin('resumes', { user: USER })).state, 'fetch');
ok('after a 429 from Ola Maps we pause for 30 seconds, then resume');

const usage = (await role('authenticated', 'SELECT public.get_geo_usage() r', [], ADMIN))[0].r;
const today = usage.days[0];
assert.ok(usage.limit === 2700 && Number(today.credits) > 0 && Number(today.cache_hits) >= 1 && Number(today.limited) > 0 && Number(today.quota_refused) > 0 && Number(today.errors) >= 2);
await root(`INSERT INTO private.geo_usage (day, op, provider_calls, credits) VALUES (date_trunc('month', now() AT TIME ZONE 'UTC')::date - 3, 'route', 7, 7)`);
const months = (await role('authenticated', 'SELECT public.get_geo_usage() r', [], ADMIN))[0].r.months;
const sum = async (op) => Number((await root(`SELECT sum(provider_calls) n FROM private.geo_usage WHERE op = '${op}' AND day >= date_trunc('month', now() AT TIME ZONE 'UTC')::date`))[0].n);
const thisMonth = new Date().toISOString().slice(0, 7);
assert.equal(Number(months.find((m) => m.month === thisMonth && m.op === 'autocomplete').calls), await sum('autocomplete'));
assert.deepEqual(months.filter((m) => m.month < thisMonth).map((m) => [m.op, Number(m.calls)]), [['route', 7]]);
ok('reviewers see the calls of each month by type');
await root(`UPDATE private.geo_cache SET expires_at = now() - interval '8 days'`);
await root(`INSERT INTO private.geo_counters VALUES ('old', now() - interval '3 days', 1)`);
await root('SELECT private.clean_geo()');
assert.equal((await root('SELECT count(*)::int n FROM private.geo_cache'))[0].n, 0);
assert.equal((await root(`SELECT count(*)::int n FROM private.geo_counters WHERE bucket = 'old'`))[0].n, 0);
ok('reviewers can see usage, and old data is removed');
console.log('ALL GEO TESTS PASSED');
process.exit(0);
