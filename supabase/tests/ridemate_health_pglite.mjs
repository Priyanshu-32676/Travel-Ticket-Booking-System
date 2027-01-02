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
const AAL2 = () => JSON.stringify({ aal: 'aal2', amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] });
const root = async (sql, params) => (await db.query(sql, params)).rows;
const call = async (user, expr) => {
  await db.exec(`SET request.jwt.claim.sub = '${user}'; SET request.jwt.claims = '${AAL2()}'; SET ROLE authenticated;`);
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
// Two things are missing on every new server: a back-up, and authenticator apps for the administrators.
assert.deepEqual(await problems(), ['amber backup_old', 'amber staff_no_app 2 of 2']);
for (const u of [SUPER, REVIEWER]) await root("INSERT INTO auth.mfa_factors (user_id, status) VALUES ($1, 'verified')", [u]);
await root("INSERT INTO private.ride_backups (made_on, sha256, restored) VALUES (private.ist_today(), repeat('a', 64), true)");
const calm = await health();
assert.deepEqual([calm.problems, calm.functions, calm.super], [[], [], false]);
assert.doesNotMatch(JSON.stringify(calm), /schedule|project\.example|@example\.com|secret/i);
ok('only reviewers see it, a calm server has no problems, and nothing secret is in the answer');

assert.deepEqual([await call(REVIEWER, 'public.check_ride_functions()'), await call(SUPER, 'public.check_ride_functions()')], [{ asked: true }, { asked: false }]);
const asked = await root('SELECT id, url FROM net.calls ORDER BY id');
assert.equal(asked.length, 12);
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
const judge = async (change) => { const f = structuredClone(facts); f.jobs = []; f.functions = []; for (const [path, v] of Object.entries(change)) { const [a, b] = path.split('.'); f[a] = b ? { ...f[a], [b]: v } : v; } return (await root('SELECT key, level, step, tell FROM private.ride_health_problems($1::jsonb) ORDER BY 1', [JSON.stringify(f)])).map((r) => `${r.level} ${r.key}${r.step ? ` ${r.step} ${r.tell}` : ''}`); };
const hoursAgo = (n) => new Date(Date.now() - n * 3600e3).toISOString();
for (const [change, expected] of [
  [{}, []], [{ 'geo.credits': 1889 }, []], [{ 'geo.credits': 1890 }, ['amber geo_quota 70 null']], [{ 'geo.credits': 2295 }, ['amber geo_quota 85 day']], [{ 'geo.credits': 2565 }, ['red geo_quota 95 day']], [{ 'geo.credits': 2700 }, ['red geo_quota 95 day']], [{ 'geo.paused': true }, ['red geo_paused']],
  [{ 'email.tickets_sent': 200, 'email.rides_sent': 9 }, []], [{ 'email.tickets_sent': 200, 'email.rides_sent': 10 }, ['amber email_quota 70 null']], [{ 'email.tickets_sent': 200, 'email.rides_sent': 55 }, ['amber email_quota 85 day']], [{ 'email.tickets_sent': 300 }, ['red email_quota 95 day']], [{ live_members: 170 }, ['amber live_quota 85 day']], [{ 'email.oldest_waiting': hoursAgo(0.5), 'email.waiting': 3 }, []], [{ 'email.oldest_waiting': hoursAgo(2), 'email.waiting': 3 }, ['red email_waiting']],
  [{ 'email.tickets_failed': 1 }, ['amber email_failed']], [{ 'notices.failures': [{ channel: 'push', error: 'X', n: 9 }] }, []], [{ 'payments.oldest_payout': hoursAgo(50), 'payments.payout_due': 1 }, ['amber payout_waiting']],
  [{ 'payments.oldest_refund': hoursAgo(80), 'payments.refund_due': 1 }, ['red refund_waiting']], [{ 'payments.on_hold': 1 }, ['amber payment_hold']], [{ 'database.connections': 46, 'database.connections_max': 60 }, ['amber connections 70 null']], [{ 'database.connections': 57, 'database.connections_max': 60 }, ['red connections 95 day']],
  [{ 'database.bytes': 349 * 1048576 }, []], [{ 'database.bytes': 350 * 1048576 }, ['amber database_size 70 week']], [{ 'database.bytes': 425 * 1048576 }, ['amber database_size 85 week']], [{ 'database.bytes': 475 * 1048576 }, ['red database_size 95 week']], [{ 'storage.bytes': 700 * 1048576 }, ['amber storage_size 70 week']],
  [{ 'security.bad_codes': 2 }, []], [{ 'security.bad_codes': 3 }, ['red bad_codes']], [{ 'security.recovery_used': 1 }, ['red recovery_used']], [{ 'security.bad_signatures': 1 }, ['amber bad_signatures']], [{ 'security.bad_signatures': 10 }, ['red bad_signatures']], [{ 'security.staff_refused': 19 }, []], [{ 'security.staff_refused': 20 }, ['amber staff_refused']],
  [{ 'security.curious': 1 }, ['red staff_curious']], [{ 'security.at_limit': 1 }, ['amber at_limit']], [{ 'security.flooded': 1 }, ['amber notice_flood']], [{ 'security.backup': { made_on: hoursAgo(24 * 12).slice(0, 10) } }, ['amber backup_old']], [{ 'calls.ok': 750, 'calls.silent': 14, 'calls.failed': 0 }, []], [{ 'calls.ok': 50, 'calls.silent': 14, 'calls.failed': 0 }, ['red calls_failing']],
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

// Security: what the database and the functions count themselves
await assert.rejects(call(SUPER, "public.count_security_event('staff_refused')"), /permission denied/);
await assert.rejects(root("SELECT public.count_security_event('anything')"), /security_counts_kind_check/);
for (let i = 0; i < 25; i += 1) await root("SELECT public.count_security_event('staff_refused')");
assert.equal((await root('SELECT count(*)::int AS n FROM private.security_counts'))[0].n, 1, 'a flood stays one row');
await root("UPDATE public.usage_limits SET per_day = 2 WHERE name = 'staff_documents'");
for (let i = 0; i < 3; i += 1) await root("INSERT INTO public.ride_verification_audit (actor_id, target_user_id, action, entity_type, entity_id) VALUES ($1, $2, 'OPEN_DOCUMENT', 'ride_documents', $2)", [REVIEWER, MEMBER]);
await root("INSERT INTO public.audit_logs (actor_id, action, table_name) SELECT $1::uuid, a, 'staff_recovery_codes' FROM unnest(ARRAY['STAFF_RECOVERY_REFUSED', 'STAFF_RECOVERY_REFUSED', 'STAFF_RECOVERY_REFUSED', 'STAFF_RECOVERY_USED']) a", [REVIEWER]);
const seen = (await problems()).filter((p) => /staff|code|recovery/.test(p));
assert.deepEqual(seen, ['red bad_codes 3', 'red recovery_used 1', 'red staff_curious 1', 'amber staff_refused 25']);
ok('refused staff calls, wrong and used recovery codes, and an administrator who opens too many documents are found');

// A new browser of an administrator: the first one is only remembered, a browser update is not new, another browser is told once to that person
const signIn = (user, agent) => root('INSERT INTO auth.sessions (user_id, user_agent) VALUES ($1, $2)', [user, agent]);
const browserNotices = () => root("SELECT user_id FROM public.ride_notifications WHERE dedupe_key LIKE 'browser:%'");
await signIn(REVIEWER, 'Chrome/140.0 (Android 15)'); await signIn(MEMBER, 'Anything');
await root('SELECT private.watch_ride_health()');
await root("UPDATE private.staff_browsers SET first_seen = now() - interval '1 day'");
await signIn(REVIEWER, 'Chrome/141.0 (Android 16)');
await root('SELECT private.watch_ride_health()');
assert.deepEqual(await browserNotices(), []);
await signIn(REVIEWER, 'Firefox/9 (Windows)');
await root('SELECT private.watch_ride_health()'); await root('SELECT private.watch_ride_health()');
assert.deepEqual(await browserNotices(), [{ user_id: REVIEWER }]);
ok('an administrator is told about a sign-in from a new browser, once');

// Back-ups
await assert.rejects(call(REVIEWER, "public.record_ride_backup(CURRENT_DATE, repeat('b', 64), true)"), /FORBIDDEN/);
await assert.rejects(call(SUPER, "public.record_ride_backup(CURRENT_DATE, 'short', true)"), /VALIDATION_ERROR/);
await root("UPDATE private.ride_backups SET made_on = made_on - 30");
await root('SELECT private.watch_ride_health()'); await root('SELECT private.watch_ride_health()');
assert.equal((await told()).filter((n) => /no back-up/.test(n.body)).length, 1);
await call(SUPER, "public.record_ride_backup(CURRENT_DATE - 1, repeat('B', 64), false)");
assert.ok(!(await problems()).some((p) => /backup/.test(p)));
const { backup } = (await health()).security;
assert.deepEqual([backup.restored, Boolean(backup.tested_on)], [false, true]);
ok('an old back-up is told once a week, and a new one is written down by a Super Admin');

const slow = await root("SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename ~ '^rides?(_|$)' AND regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), 'SELECT auth\\.uid\\(\\)', '', 'g') ~ 'auth\\.uid'");
assert.deepEqual(slow, []);
ok('every direct-reading rule asks once who is asking');
console.log('All health checks passed.');
