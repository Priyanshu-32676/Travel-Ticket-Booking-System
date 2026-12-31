// The nightly file clean-up with a real storage: old pictures leave it, everything else stays.
//   Start as described in browser_journey.mjs, then: node supabase/tests/private/cleanup_journey.mjs
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { GATEWAY, accept, person, run, sql } from './world.mjs';

const admin = createClient(GATEWAY, process.env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const bucket = admin.storage.from('ridemate-docs');
const ok = (m) => console.log(`PASS: ${m}`);
const who = await person('Test Cleaner');
await accept(who, 'join');
sql(`INSERT INTO public.ride_members (user_id, display_name, membership_status, terms_accepted_at, terms_version, privacy_consent_at) VALUES ('${who.id}', 'Test', 'active', now(), 'v1', now())`);
const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
async function document(category, status, days) {
  const path = `${who.id}/${category}/${crypto.randomUUID()}.jpg`;
  assert.equal((await bucket.upload(path, picture, { contentType: 'image/jpeg' })).error, null);
  if (status) sql(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, status, created_at, reviewed_at) VALUES ('${who.id}', '${category}', '${path}', 'x.jpg', 'image/jpeg', 7, '${status}', now() - interval '${days} days', now() - interval '${days} days')`);
  else sql(`UPDATE storage.objects SET created_at = now() - interval '${days} days' WHERE name = '${path}'`);
  return path;
}
const there = async (path) => !(await bucket.download(path)).error;
const nightly = (secret) => fetch(`${GATEWAY}/functions/v1/clean_ridemate_docs`, { method: 'POST', headers: secret ? { 'x-scheduler-secret': secret } : {} });
const [refused, recent, valid, halfUpload] = await Promise.all([document('identity_age', 'rejected', 100), document('profile_photo', 'rejected', 20), document('driving_licence', 'approved', 300), document('rc', null, 3)]);

for (const secret of [null, 'wrong']) assert.equal((await nightly(secret)).status, 401);
sql('UPDATE public.ride_feature_flags SET cleanup_enabled = false');
assert.deepEqual(await (await nightly('private-test-schedule')).json(), { deleted: 0 });
assert.ok(await there(refused));
ok('a stranger is refused, and while the clean-up is off no file is touched');

sql('UPDATE public.ride_feature_flags SET cleanup_enabled = true');
const { deleted } = await (await nightly('private-test-schedule')).json();
assert.ok(deleted >= 2);
assert.deepEqual(await Promise.all([refused, recent, valid, halfUpload].map(there)), [false, true, true, false]);
assert.equal(sql(`SELECT count(*) FROM public.ride_documents WHERE file_path = '${refused}' AND file_deleted_at IS NOT NULL AND status = 'rejected'`), '1');
assert.equal(sql(`SELECT count(*) FROM public.ride_verification_audit WHERE target_user_id = '${who.id}' AND action = 'FILE_DELETED'`), '1');
assert.deepEqual(await (await nightly('private-test-schedule')).json(), { deleted: 0 });
sql('UPDATE public.ride_feature_flags SET cleanup_enabled = false');
ok('the old refused picture and the half upload are gone from the storage; the record, the recent and the valid file stay');
console.log(`Clean-up journey ${run} passed on the private backend`);
