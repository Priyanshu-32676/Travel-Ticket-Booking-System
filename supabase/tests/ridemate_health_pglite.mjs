// System health: only for reviewers, only measured numbers, every kind of problem found, one alert a day, functions asked at most once a minute.
import { postgis } from '@electric-sql/pglite-postgis';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
// Small stand-ins for the vault, pg_net and pg_cron
await db.exec(`CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets (name TEXT, decrypted_secret TEXT);
  CREATE FUNCTION vault.create_secret(s TEXT, n TEXT) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO vault.decrypted_secrets VALUES (n, s); SELECT gen_random_uuid() $$;
  INSERT INTO vault.decrypted_secrets VALUES ('project_url', 'https://project.example'), ('email_scheduler_secret', 'schedule');
  CREATE SCHEMA net; CREATE TABLE net.calls (id BIGSERIAL, url TEXT); CREATE TABLE net._http_response (id BIGINT, status_code INTEGER, content TEXT, timed_out BOOLEAN, created TIMESTAMPTZ DEFAULT now());
  CREATE FUNCTION net.http_get(url TEXT, params JSONB DEFAULT '{}', headers JSONB DEFAULT '{}', timeout_milliseconds INTEGER DEFAULT 1000) RETURNS BIGINT LANGUAGE sql AS $$ INSERT INTO net.calls (url) VALUES (url) RETURNING id $$;
  CREATE FUNCTION net.http_post(url TEXT, headers JSONB, body JSONB, timeout_milliseconds INTEGER) RETURNS BIGINT LANGUAGE sql AS $$ SELECT 1::bigint $$;`);
const files = migrations();
for (const sql of files) await db.exec(sql);
await db.exec(`CREATE SCHEMA IF NOT EXISTS cron; CREATE TABLE cron.job (jobid BIGINT, jobname TEXT, schedule TEXT, active BOOLEAN);
  CREATE TABLE cron.job_run_details (runid BIGSERIAL, jobid BIGINT, start_time TIMESTAMPTZ, status TEXT, return_message TEXT);`);

const id = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const [MEMBER, SUPER, REVIEWER] = [1, 2, 3].map(id);
const root = async (sql, params) => (await db.query(sql, params)).rows;
const call = async (user, expr) => {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;`);
  try { return (await db.query(`SELECT ${expr} AS r`)).rows[0].r; } finally { await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '';`); }
};
const ok = (m) => console.log(`PASS: ${m}`);
for (const u of [MEMBER, SUPER, REVIEWER]) {
  await root('INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, now())', [u, `${u}@example.com`]);
  await root(`INSERT INTO public.profiles (id, full_name, phone) VALUES ($1, 'Test Person', '9999999999') ON CONFLICT (id) DO NOTHING`, [u]);
  if (u !== MEMBER) {
    await root(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`, [u]);
    await root('INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ($1, $2)', [u, u === SUPER]);
  }
}
const health = () => call(REVIEWER, 'public.get_ride_health()');
const problems = async () => (await health()).problems.map((p) => `${p.level} ${p.key} ${p.detail ?? ''}`.trim());

for (const f of ['get_ride_health', 'check_ride_functions']) await assert.rejects(call(MEMBER, `public.${f}()`), /FORBIDDEN_ROLE/);
await assert.rejects(call(REVIEWER, 'private.ride_health_facts()'), /permission denied/);
const calm = await health();
assert.deepEqual([calm.problems, calm.functions, calm.super], [[], [], false]);
assert.doesNotMatch(JSON.stringify(calm), /schedule|project\.example|@example\.com|secret/i);
ok('only reviewers see it, a calm server has no problems, and nothing secret is in the answer');

assert.deepEqual([await call(REVIEWER, 'public.check_ride_functions()'), await call(SUPER, 'public.check_ride_functions()')], [{ asked: true }, { asked: false }]);
const asked = await root('SELECT id, url FROM net.calls ORDER BY id');
assert.equal(asked.length, 11);
assert.ok((await health()).functions.every((f) => f.waiting && f.status === null));
for (const { id: n, url } of asked) await root('INSERT INTO net._http_response (id, status_code) VALUES ($1, $2)', [n, /ridemate_geo$/.test(url) ? 404 : /evidence$/.test(url) ? null : 401]);
assert.deepEqual(await problems(), ['red function_down ridemate_evidence', 'red function_down ridemate_geo']);
ok('functions are asked once a minute at most; a missing and a silent one are found, a refusal means that it is there');

await db.exec(`INSERT INTO cron.job VALUES (1, 'ridemate-deliveries-every-minute', '* * * * *', true), (2, 'ridemate-clean-up-nightly', '10 21 * * *', true), (3, 'ridemate-reminders-every-15-minutes', '7,22,37,52 * * * *', true), (4, 'ridemate-payment-sync-every-5-minutes', '*/5 * * * *', true), (5, 'ridemate-policy-reminder-daily', '20 5 * * *', false), (6, 'something-else', '* * * * *', true);
  INSERT INTO cron.job_run_details (jobid, start_time, status, return_message) VALUES (1, now() - interval '20 minutes', 'succeeded', ''), (2, now() - interval '20 hours', 'succeeded', ''), (3, now() - interval '12 minutes', 'succeeded', ''), (4, now() - interval '9 minutes', 'succeeded', ''), (4, now() - interval '4 minutes', 'failed', E'ERROR: canceling statement\nCONTEXT: private text');`);
const now = await health();
assert.deepEqual(now.problems.filter((p) => p.key.startsWith('job')).map((p) => `${p.key} ${p.detail}`), ['job_failed ridemate-payment-sync-every-5-minutes', 'job_late ridemate-deliveries-every-minute', 'job_off ridemate-policy-reminder-daily']);
assert.equal(now.jobs.find((j) => j.failed)?.message, 'ERROR: canceling statement');
ok('a job that failed, one that stopped and one that is off are found; a daily job may be quiet for a day');

const facts = (await root('SELECT private.ride_health_facts() AS f'))[0].f;
const judge = async (change) => { const f = structuredClone(facts); f.jobs = []; f.functions = []; for (const [path, v] of Object.entries(change)) { const [a, b] = path.split('.'); f[a] = { ...f[a], [b]: v }; } return (await root('SELECT key, level FROM private.ride_health_problems($1::jsonb) ORDER BY 1', [JSON.stringify(f)])).map((r) => `${r.level} ${r.key}`); };
const hoursAgo = (n) => new Date(Date.now() - n * 3600e3).toISOString();
for (const [change, expected] of [
  [{}, []], [{ 'geo.credits': 2100 }, []], [{ 'geo.credits': 2200 }, ['amber geo_quota']], [{ 'geo.credits': 2700 }, ['red geo_quota']], [{ 'geo.paused': true }, ['red geo_paused']],
  [{ 'email.tickets_sent': 200, 'email.rides_sent': 45 }, ['amber email_quota']], [{ 'email.tickets_sent': 300 }, ['red email_quota']], [{ 'email.oldest_waiting': hoursAgo(0.5), 'email.waiting': 3 }, []], [{ 'email.oldest_waiting': hoursAgo(2), 'email.waiting': 3 }, ['red email_waiting']],
  [{ 'email.tickets_failed': 1 }, ['amber email_failed']], [{ 'notices.failures': [{ channel: 'push', error: 'X', n: 9 }] }, []], [{ 'payments.oldest_payout': hoursAgo(50), 'payments.payout_due': 1 }, ['amber payout_waiting']],
  [{ 'payments.oldest_refund': hoursAgo(80), 'payments.refund_due': 1 }, ['red refund_waiting']], [{ 'payments.on_hold': 1 }, ['amber payment_hold']], [{ 'database.connections': 46, 'database.connections_max': 60 }, ['amber connections']], [{ 'database.connections': 56, 'database.connections_max': 60 }, ['red connections']],
  [{ 'database.bytes': 420 * 1048576 }, ['amber database_size']], [{ 'database.bytes': 480 * 1048576 }, ['red database_size']], [{ 'calls.ok': 750, 'calls.silent': 14, 'calls.failed': 0 }, []], [{ 'calls.ok': 50, 'calls.silent': 14, 'calls.failed': 0 }, ['red calls_failing']],
]) assert.deepEqual(await judge(change), expected, JSON.stringify(change));
ok('limits, waiting money, waiting e-mails and failing calls are judged as written, at the edges too');

const told = () => root("SELECT user_id, body, link FROM public.ride_notifications WHERE event_type = 'SYSTEM_ALERT' ORDER BY body");
await root("UPDATE private.ride_function_probes SET asked_at = now() - interval '30 minutes'");
await root('SELECT private.watch_ride_health()');
const first = await told();
assert.equal(first.length, 3);
assert.ok(first.every((n) => n.user_id === SUPER && n.link === '/admin/ridemate?section=health'));
assert.match(first[0].body, /^A scheduled job failed: ridemate-payment-sync/);
await root('SELECT private.watch_ride_health()');
assert.equal((await told()).length, 3);
assert.equal((await root("SELECT count(*)::int AS n FROM public.ride_deliveries WHERE event_type = 'SYSTEM_ALERT' AND channel = 'email'"))[0].n, 3);
assert.equal((await health()).alerts.length, 3);
ok('red problems go to the Super Admin by notice and e-mail, each once a day, and the page lists them');

const slow = await root("SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename ~ '^rides?(_|$)' AND regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), 'SELECT auth\\.uid\\(\\)', '', 'g') ~ 'auth\\.uid'");
assert.deepEqual(slow, []);
ok('every direct-reading rule asks once who is asking');
console.log('All health checks passed.');
