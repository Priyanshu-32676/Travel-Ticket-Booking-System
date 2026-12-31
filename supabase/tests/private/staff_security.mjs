// Second step of signing in, recovery, "confirm that it is you", sealed values and hostile files with real sign-ins, a real
// authenticator code and the real functions. Only on this computer.   node supabase/tests/private/staff_security.mjs
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, GATEWAY, PASSWORD, accept, admin, person, preview, specimens, sql, upload } from './world.mjs';

const ok = (m) => console.log(`PASS: ${m}`);
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
function totp(secret) { // RFC 6238, what the app on a phone does
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const time = Buffer.alloc(8); time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', key).update(time).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const again = async (p) => { const client = createClient(GATEWAY, ANON_KEY, { auth: { persistSession: false } }); const r = await client.auth.signInWithPassword({ email: p.email, password: PASSWORD }); assert.ifError(r.error); return client; };
const fn = async (client, name, body, headers = {}) => { const t = (await client.auth.getSession()).data.session?.access_token ?? ANON_KEY; const r = await fetch(`${GATEWAY}/functions/v1/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${t}`, apikey: ANON_KEY, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() }; };
const state = async (c) => (await c.rpc('my_staff_session')).data;
const older = (p, method, minutes) => sql(`UPDATE auth.mfa_amr_claims a SET updated_at = now() - interval '${minutes} minutes' FROM auth.sessions s WHERE s.id = a.session_id AND s.user_id = '${p.id}' AND a.authentication_method = '${method}'`);

const [boss, desk, dev, eve] = await Promise.all([person('Boss Safe', 'reviewer'), person('Desk Safe', 'admin'), person('Dev Safe'), person('Eve Safe')]);

// 1. Nothing changes for an administrator without an app; then the app is set up with a real code
assert.deepEqual([await state(boss.client), await state(desk.client), await state(eve.client)], ['ok', 'ok', 'not_staff']);
const { data: app, error } = await boss.client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Test phone' }); assert.ifError(error);
assert.equal(await state(await again(boss)), 'ok', 'a setup that was not finished locks nobody out');
assert.ok((await boss.client.auth.mfa.challengeAndVerify({ factorId: app.id, code: '000000' })).error);
assert.ifError((await boss.client.auth.mfa.challengeAndVerify({ factorId: app.id, code: totp(app.totp.secret) })).error);
assert.equal(await state(boss.client), 'ok');
const codes = (await boss.client.rpc('create_staff_recovery_codes')).data; assert.equal(codes.length, 10);
ok('an administrator sets up an authenticator app; before the code was confirmed the password alone still worked');

// 2. A stolen password
const thief = await again(boss);
assert.equal(await state(thief), 'second_step');
assert.match((await thief.rpc('get_ride_admin_payments')).error.message, /FORBIDDEN/);
assert.deepEqual((await thief.from('bookings').select('id').limit(1)).data, []);
assert.equal((await fn(thief, 'manage_refund_case', { action: 'list' })).status >= 400, true);
assert.match((await fn(thief, 'manage_refund_case', { action: 'approve', data: {} })).text, /SECOND_STEP_REQUIRED|FORBIDDEN/);
assert.ok((await thief.auth.mfa.unenroll({ factorId: app.id })).error, 'the app cannot be removed with the password alone');
assert.equal((await thief.rpc('use_staff_recovery_code', { p_code: 'aaaaa-aaaaa-aaaaa-aaaaa' })).data, false);
ok('password without the app: no admin table, no admin function, no money function, and the app cannot be removed');

// 3. Lost phone
const found = await again(boss);
assert.equal((await found.rpc('use_staff_recovery_code', { p_code: codes[0] })).data, true);
assert.equal(await state(found), 'ok');
assert.ok((await thief.auth.refreshSession()).error, 'the other sign-in has ended');
assert.equal(sql(`SELECT count(*) FROM auth.mfa_factors WHERE user_id = '${boss.id}'`), '0');
const { data: next } = await found.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'New phone' });
assert.ifError((await found.auth.mfa.challengeAndVerify({ factorId: next.id, code: totp(next.totp.secret) })).error);
assert.equal(await state(found), 'ok');
ok('a recovery code lets the administrator back in, ends the other sign-ins, and a new phone can be set up');

// 4. The rule for everybody
assert.ok((await desk.client.rpc('set_staff_second_step_rule', { p_required: true })).error);
assert.equal((await found.rpc('set_staff_second_step_rule', { p_required: true })).error?.message ?? 'done', 'done');
try { assert.equal(await state(desk.client), 'enroll'); assert.deepEqual((await desk.client.from('audit_logs').select('id').limit(1)).data ?? [], []); } finally { await found.rpc('set_staff_second_step_rule', { p_required: false }); }
assert.equal(await state(desk.client), 'ok');
ok('with the rule on, an administrator without an app reaches only the setup');

// 5. Confirm that it is you: the token carries the time of the last code
older(boss, 'totp', 20); await found.auth.refreshSession();
const sensitive = async () => (await found.rpc('suspend_ride_member', { p_user_id: eve.id, p_reason: 'Private test' })).error?.message ?? '';
assert.match(await sensitive(), /CONFIRM_IDENTITY/);
assert.match((await fn(found, 'manage_refund_case', { action: 'approve', data: {} })).text, /CONFIRM_IDENTITY/);
assert.ifError((await found.auth.mfa.challengeAndVerify({ factorId: next.id, code: totp(next.totp.secret) })).error);
assert.doesNotMatch(await sensitive(), /CONFIRM_IDENTITY/);
assert.doesNotMatch((await fn(found, 'manage_refund_case', { action: 'approve', data: {} })).text, /CONFIRM_IDENTITY/);
ok('20 minutes after the last code, sensitive actions ask again; a new code is enough');

// 6. UPI IDs: sealed by the function, opened for the reviewer only
sql(`UPDATE public.ride_feature_flags SET membership_enabled = true, public_rides_enabled = true WHERE id = 1`);
assert.match((await fn(eve.client, 'ridemate_private', { action: 'save_upi', name: 'Eve', upi: 'eve@okbank' })).text, /FORBIDDEN|membership/i, 'no member yet');
assert.equal((await fn(createClient(GATEWAY, ANON_KEY, { auth: { persistSession: false } }), 'ridemate_private', { action: 'save_upi' })).status, 401);
for (const upi of ['nonsense', 'a@b', "x@ok'--", 'a b@okbank', '']) assert.equal((await fn(eve.client, 'ridemate_private', { action: 'save_upi', name: 'Eve', upi })).status, 400);
sql(`INSERT INTO public.ride_payout_accounts (user_id, account_name, upi_id, upi_hint) SELECT '${dev.id}', 'Dev Safe', 'enc:v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'x'; ALTER TABLE public.ride_payout_accounts DROP CONSTRAINT ride_payout_accounts_sealed; UPDATE public.ride_payout_accounts SET upi_id = 'dev.kumar@okbank' WHERE user_id = '${dev.id}'; ALTER TABLE public.ride_payout_accounts ADD CONSTRAINT ride_payout_accounts_sealed CHECK (private.is_sealed(upi_id)) NOT VALID`);
assert.equal((await fn(eve.client, 'ridemate_private', {}, { 'x-scheduler-secret': 'wrong' })).status, 400);
const run = await fn(eve.client, 'ridemate_private', {}, { 'x-scheduler-secret': 'private-test-schedule' });
assert.equal(run.status, 200, run.text); console.log('  sealed:', run.text);
const stored = sql(`SELECT upi_id FROM public.ride_payout_accounts WHERE user_id = '${dev.id}'`);
assert.match(stored, /^enc:v1:/); assert.doesNotMatch(stored, /okbank/);
assert.equal(sql(`SELECT upi_hint FROM public.ride_payout_accounts WHERE user_id = '${dev.id}'`), 'de•••@okbank');
for (let i = 0; i < 40 && sql('SELECT count(*) FROM public.list_ride_unsealed(1)') !== '0'; i += 1) await fn(eve.client, 'ridemate_private', {}, { 'x-scheduler-secret': 'private-test-schedule' }); // at most 200 at a time
assert.equal(sql('SELECT count(*) FROM public.list_ride_unsealed(1)'), '0', 'every old value is sealed');
assert.match(await fn(eve.client, 'ridemate_private', { action: 'show_upi', payment_id: eve.id }).then((r) => r.text), /FORBIDDEN/);
for (const call of ['get_ride_data_keys', 'list_ride_unsealed', 'put_ride_sealed']) assert.ok((await found.rpc(call, call === 'list_ride_unsealed' ? { p_current: 1 } : {})).error, call);
ok('old plain values are sealed and proven to open again; strangers and even administrators reach neither keys nor sealing functions');

// 7. Files
const docs = await specimens();
await accept(eve, 'join');
assert.ifError((await eve.client.rpc('register_ride_member', { p_display_name: 'Eve Safe', p_terms_version: 'v1', p_accept_terms: true, p_accept_privacy: true })).error ?? null);
const photo = await docs.photo('Voter ID');
const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 62]), Buffer.from('Exif\0\0GPS 16.4419 80.6226 secret phone '.padEnd(60, ' '))]);
const tagged = { ...photo, bytes: Buffer.concat([photo.bytes.subarray(0, 2), exif, photo.bytes.subarray(2), Buffer.from('<script>alert(1)</script>')]) };
const sent = await upload(eve, { doc_category: 'identity_age', doc_type: 'voter_id' }, tagged);
assert.equal(sent.status, 201, JSON.stringify(sent.body));
const path = sql(`SELECT file_path FROM public.ride_documents WHERE id = '${sent.body.document_id}'`);
const back = Buffer.from(await (await admin.storage.from('ridemate-docs').download(path)).data.arrayBuffer());
assert.ok(!back.includes('GPS 16.44') && !back.includes('<script>') && back.length > 1000);
const evil = (body) => ({ name: 'scan.pdf', type: 'application/pdf', bytes: Buffer.from(body, 'latin1') });
const packed = deflateSync(Buffer.from('<< /S /JavaScript /JS (app.alert(1)) >>')).toString('latin1');
for (const [why, file] of Object.entries({
  'JavaScript': evil('%PDF-1.4 1 0 obj << /S /JavaScript /JS (x) >> endobj'), 'an escaped name': evil('%PDF-1.4 1 0 obj << /S /J#61vaScript >> endobj'), 'packed code': evil(`%PDF-1.5\n1 0 obj << /Type /ObjStm /Filter /FlateDecode >> stream\n${packed}\nendstream endobj`),
  'a password': evil('%PDF-1.4 trailer << /Encrypt 3 0 R >>'), 'a web page': { name: 'a.jpg', type: 'image/jpeg', bytes: Buffer.from('<html><script>1</script>') }, 'half a picture': { ...photo, bytes: photo.bytes.subarray(0, 900) }, 'an SVG': { name: 'a.svg', type: 'image/svg+xml', bytes: Buffer.from('<svg onload="x"/>') },
})) { const r = await upload(eve, { doc_category: 'identity_age', doc_type: 'voter_id' }, file); assert.equal(r.status, 400, `${why}: ${JSON.stringify(r)}`); assert.match(r.body.error, /active content|damaged|JPG/i, why); }
const good = await upload(eve, { doc_category: 'identity_age', doc_type: 'voter_id' }, await docs.scan('Voter ID')); assert.equal(good.status, 201, JSON.stringify(good.body));
ok('a photo is stored without place and phone; code in a PDF (open, escaped, packed), passwords, damaged and false pictures are refused; a normal scan passes');
await docs.close();

// 8. The same with the website: setup, sign out, code, lost phone
const SITE = process.env.SITE || 'http://localhost:5188';
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await browser.newPage({ viewport: { width: 390, height: 844 } }); p.setDefaultTimeout(15000);
const faults = []; p.on('pageerror', (e) => faults.push(e.message)); p.on('console', (m) => { if (/Content Security/.test(m.text())) faults.push(m.text()); });
const signIn = async () => { await p.goto(`${SITE}/login`); await p.getByLabel(/email/i).first().fill(desk.email); await p.locator('input[type=password]').fill(PASSWORD); await p.getByRole('button', { name: /^(log in|sign in)$/i }).click(); await p.waitForURL(/\/admin/); };
await signIn(); await p.goto(`${SITE}/admin/security`);
await p.getByRole('button', { name: 'Set up now' }).click();
const picture = p.getByAltText(/QR code/); await picture.waitFor(); assert.ok(await picture.evaluate((i) => i.complete && i.naturalWidth > 0), 'the QR code is shown');
const secret = await p.locator('code').innerText();
await p.getByLabel(/Enter the 6 digits/).fill(totp(secret)); await p.getByRole('button', { name: 'Switch on' }).click();
const list = p.locator('ul.font-mono li'); await list.first().waitFor(); const [paper] = await list.allInnerTexts();
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/s-codes.png`, fullPage: true });
await p.getByLabel('I have written the codes down').check(); await p.getByRole('button', { name: 'Done' }).click();
await p.getByText('10 recovery codes left.').waitFor();
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await signIn(); await p.getByRole('heading', { name: 'One more step' }).waitFor();
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/s-gate.png` });
await p.getByRole('button', { name: 'Phone lost?' }).click(); await p.getByLabel('Recovery code').fill(paper); await p.getByRole('button', { name: 'Continue' }).click();
await p.goto(`${SITE}/admin/security`); await p.getByRole('heading', { name: 'Authenticator app: off' }).waitFor();
// A sensitive action after a long time asks for the password and then goes through
older(desk, 'password', 30); await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token')); const s = JSON.parse(localStorage[k]); s.expires_at = 1; localStorage[k] = JSON.stringify(s); });
await p.goto(`${SITE}/admin/settings`); await p.getByLabel(/agency name/i).fill('Private Test Travels'); await p.getByLabel(/^phone/i).first().fill('9000012345'); await p.getByLabel(/^email/i).first().fill('office@private-test.example');
await p.getByRole('button', { name: 'Save settings' }).click();
await p.getByRole('heading', { name: 'Please confirm that it is you' }).waitFor();
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/s-confirm.png` });
await p.getByLabel('Your password', { exact: true }).fill(PASSWORD); await p.getByRole('button', { name: 'Confirm' }).click();
await p.getByRole('heading', { name: 'Please confirm that it is you' }).waitFor({ state: 'detached' });
await p.getByText(/saved|updated/i).first().waitFor();
assert.deepEqual(faults, []);
await browser.close();
ok('on a phone-sized screen: setup with a picture, code after signing in, recovery code, and the password again before settings are saved');
process.exit(0);
