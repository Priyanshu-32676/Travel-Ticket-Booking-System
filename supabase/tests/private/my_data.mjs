// "Download my data", "Ask to delete my data" and the deletion by a Super Admin, with real sign-ins, the real API, the real storage and
// the page itself. Also the count of refused staff calls. Only on this computer.   node supabase/tests/private/my_data.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { ANON_KEY, GATEWAY, PASSWORD, accept, admin, person, preview, specimens, sql, tick, upload } from './world.mjs';

const ok = (m) => console.log(`PASS: ${m}`);
const APP = process.env.APP_URL ?? 'http://localhost:5188';
const [boss, dev, rita] = await Promise.all([person('Boss Data', 'reviewer'), person('Dev Data'), person('Rita Data')]);
for (const p of [dev, rita]) {
  assert.ifError((await accept(p, 'join')).error);
  await p.rpc('register_ride_member', { p_display_name: p.name.split(' ')[0], p_terms_version: 'x', p_accept_terms: true, p_accept_privacy: true, p_details: { legal_name: p.name, date_of_birth: '1996-04-04', city: 'Guntur', state: 'Andhra Pradesh', member_category: 'other', accept_safety: true } });
}
const papers = await specimens();
const sent = await upload(dev, { doc_category: 'identity_age', doc_type: 'voter_id' }, await papers.photo('Identity', 'Dev Data'));
await papers.close();
assert.equal(sent.status, 201, JSON.stringify(sent.body));
const [docId, path] = sql(`SELECT id, file_path FROM public.ride_documents WHERE owner_id = '${dev.id}'`).split('|');
await dev.client.from('ride_emergency_contacts').insert({ user_id: dev.id, name: 'Mother', phone: '9111111111' });

// 1. The page: the copy as a file, then the request
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
await page.goto(`${APP}/login`);
await page.getByLabel(/e-?mail/i).first().fill(dev.email); await page.getByLabel(/^password/i).first().fill(PASSWORD);
await page.getByRole('button', { name: /^(log ?in|sign ?in)$/i }).click();
await page.waitForURL(/customer/);
await page.goto(`${APP}/customer/ridemate/account`);
const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()]);
const copy = JSON.parse(readFileSync(await file.path(), 'utf8'));
assert.deepEqual([copy.account.email, copy.membership.legal_name, copy.emergency_contacts[0].name, copy.documents.length], [dev.email, 'Dev Data', 'Mother', 1]);
assert.doesNotMatch(JSON.stringify(copy), /Rita|enc:v|file_path/);
await page.getByRole('button', { name: 'Ask to delete my data' }).click();
await tick(page.getByRole('dialog'));
await page.getByRole('button', { name: 'Send request' }).click();
await page.getByText(/^Request \S+ is sent/).waitFor();
await browser.close();
ok('the member loads the own data as a file and asks for the deletion on a phone-sized page');

// 2. The deletion
assert.match((await dev.client.rpc('erase_ride_member', { p_user: rita.id, p_reason: 'not allowed', p_really: true })).error.message, /FORBIDDEN/);
const plan = await boss.rpc('erase_ride_member', { p_user: dev.id, p_reason: '', p_really: false });
assert.deepEqual([plan.done, plan.blocks, plan.files], [false, [], 1]);
assert.equal((await boss.rpc('erase_ride_member', { p_user: dev.id, p_reason: 'request of the test', p_really: true })).done, true);
assert.equal(sql(`SELECT display_name || coalesce(legal_name, '-') || coalesce(date_of_birth::text, '-') FROM public.ride_members WHERE user_id = '${dev.id}'`), 'Former member--');

{ const { data: paths } = await admin.rpc('claim_ride_files'); assert.ok(paths.includes(path)); assert.ifError((await admin.storage.from('ridemate-docs').remove(paths)).error); await admin.rpc('mark_ride_files_deleted', { p_paths: paths }); }
assert.ok((await admin.storage.from('ridemate-docs').download(path)).error, 'the picture is gone');
assert.notEqual((await preview(boss, docId)).status, 200);
assert.equal(sql(`SELECT count(*) FROM public.ride_members WHERE user_id = '${rita.id}' AND legal_name = 'Rita Data'`), '1');
ok('a Super Admin deletes it, the picture leaves the storage, and nobody else is touched');

// 3. A customer at a staff function is refused and counted, without a name
const before = Number(sql(`SELECT coalesce(sum(n), 0) FROM private.security_counts WHERE kind = 'staff_refused'`));
const token = (await rita.client.auth.getSession()).data.session.access_token;
const answer = await fetch(`${GATEWAY}/functions/v1/upload_agency_asset`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY }, body: new FormData() });
assert.equal(answer.status, 403);
assert.equal(Number(sql(`SELECT coalesce(sum(n), 0) FROM private.security_counts WHERE kind = 'staff_refused'`)), before + 1);
assert.equal((await boss.rpc('get_ride_health')).security.staff_refused >= 1, true);
ok('a customer who calls a staff function is refused, and System health counts it');
