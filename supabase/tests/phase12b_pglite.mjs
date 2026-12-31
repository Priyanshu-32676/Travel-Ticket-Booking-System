import { AUTH_STUB } from './auth_stub.mjs';
import { postgis } from '@electric-sql/pglite-postgis';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ACCEPTED, LEGAL_BASIS, memberPapers, vehiclePapers } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(`
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ, raw_user_meta_data JSONB DEFAULT '{}'::jsonb);
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;
  ${AUTH_STUB}
  CREATE SCHEMA IF NOT EXISTS storage;
  CREATE TABLE storage.buckets (id TEXT PRIMARY KEY, name TEXT, public BOOLEAN, file_size_limit INTEGER, allowed_mime_types TEXT[]);
  CREATE TABLE storage.objects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id TEXT NOT NULL, name TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
  CREATE PUBLICATION supabase_realtime;
`);

const migDir = path.resolve(import.meta.dirname, '../migrations');
const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
assert.ok(files.includes('20261230164348_ridemate_core_rides.sql'));
for (const f of files) {
  await db.exec(fs.readFileSync(path.join(migDir, f), 'utf8'));
}
await db.exec(LEGAL_BASIS + ACCEPTED); // these two rules have their own tests
console.log(`PASS: Loaded all ${files.length} migrations`);

const custId = '11111111-1111-1111-1111-111111111111';
const unverifiedId = '22222222-2222-2222-2222-222222222222';
const adminId = '33333333-3333-3333-3333-333333333333';

await db.exec(`
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    ('${custId}', 'cust@example.com', now()),
    ('${unverifiedId}', 'unver@example.com', NULL),
    ('${adminId}', 'admin@example.com', now());
  INSERT INTO public.profiles (id, full_name, phone) VALUES
    ('${custId}', 'Student One', '9999999991'),
    ('${unverifiedId}', 'Unverified', '9999999992'),
    ('${adminId}', 'Admin One', '9999999993') ON CONFLICT (id) DO UPDATE SET phone = EXCLUDED.phone;
  UPDATE public.user_roles SET role = 'admin' WHERE user_id = '${adminId}';
  INSERT INTO public.ride_reviewers (user_id, is_active, is_super_admin) VALUES ('${adminId}', true, true);
`);

// 1. Feature flag disabled by default
await db.exec(`SET request.jwt.claim.sub = '${custId}';`);
await assert.rejects(() => db.exec(`SELECT public.register_ride_member('Student One', 'v1', true, true);`), /FEATURE_DISABLED/);
console.log('PASS: Disabled feature flag enforced');

await db.exec(`UPDATE public.ride_feature_flags SET membership_enabled = true, vehicle_registration_enabled = true WHERE id = 1;`);

// 2. Unverified email rejected
await db.exec(`SET request.jwt.claim.sub = '${unverifiedId}';`);
await assert.rejects(() => db.exec(`SELECT public.register_ride_member('Unverified', 'v1', true, true);`), /FORBIDDEN_UNVERIFIED_EMAIL/);
console.log('PASS: Unverified email rejected');

// 3. Valid registration + duplicate rejected
await db.exec(`SET request.jwt.claim.sub = '${custId}';`);
await db.exec(`SELECT public.register_ride_member('Student One', 'v1', true, true);`);
await assert.rejects(() => db.exec(`SELECT public.register_ride_member('Student One', 'v1', true, true);`), /duplicate key/);
console.log('PASS: Valid registration & duplicate membership rejected');

// 4. Vehicle capacity rules (2-wheeler max 2, 4-wheeler 2..9)
const v1 = await db.query(`SELECT public.register_ride_vehicle('motorcycle', 'Honda', 'Shine', 'AP39AB1234', 'Black', 'Petrol', 2) AS res`);
await db.exec(`SELECT public.register_ride_vehicle('sedan', 'Maruti', 'Dzire', 'AP39CD5678', 'White', 'Petrol', 5);`);
await assert.rejects(() => db.exec(`SELECT public.register_ride_vehicle('scooter', 'Honda', 'Activa', 'AP39EF9999', 'Red', 'Petrol', 3);`), /ride_vehicles_capacity_check/);
console.log('PASS: Two-wheeler & four-wheeler capacity rules enforced');

// 5. Document review, membership review, college review, vehicle review, suspension & reinstatement
const docRes = await db.query(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size) VALUES ('${custId}', 'identity_age', '${custId}/identity_age/d1.pdf', 'd1.pdf', 'application/pdf', 1024) RETURNING id`);
const docId = docRes.rows[0].id;
await db.exec(`SET request.jwt.claim.sub = '${custId}';`);
await assert.rejects(() => db.exec(`SELECT public.review_ride_document('${docId}', 'approved', NULL);`), /FORBIDDEN_ROLE/);

await db.exec(`SET request.jwt.claim.sub = '${adminId}'; SET request.jwt.claim.role = 'authenticated';`);
// One approved document is not enough any more: details, photo, phone and every vehicle paper count (Phase 3).
await assert.rejects(() => db.exec(`SELECT public.review_ride_document('${docId}', 'approved', NULL);`), /PROFILE_REQUIRED/);
await db.exec(memberPapers(custId));
await db.exec(`SELECT public.review_ride_document('${docId}', 'approved', NULL);`);
await assert.rejects(() => db.exec(`SELECT public.review_ride_vehicle('${v1.rows[0].res.vehicle_id}', 'approved', 'Verified');`), /ITEMS_REQUIRED/);
await db.exec(vehiclePapers(custId, v1.rows[0].res.vehicle_id));
await db.exec(`SELECT public.review_ride_membership('${custId}', 'active', 'Verified');`);
await db.exec(`SELECT public.review_ride_vehicle('${v1.rows[0].res.vehicle_id}', 'approved', 'Verified');`);
await db.exec(`SELECT public.suspend_ride_member('${custId}', 'Safety review');`);
await db.exec(`SELECT public.reinstate_ride_member('${custId}', 'Cleared');`);
const auditCount = await db.query(`SELECT count(*)::int AS c FROM public.ride_verification_audit WHERE actor_id = '${adminId}'`);
assert.equal(auditCount.rows[0].c, 5);
console.log('PASS: Designated reviewer approvals, suspension, reinstatement, and audit logging verified');

// 6. Hybrid 18+ DOB check, College verification, Document expiry, and Revoked reviewer
await assert.rejects(
  () => db.exec(`UPDATE public.ride_members SET date_of_birth = (CURRENT_DATE - INTERVAL '17 years')::date WHERE user_id = '${custId}';`),
  /ride_members_adult_dob_check/
);
console.log('PASS: Underage DOB (< 18) rejected');

const colRes = await db.query(`INSERT INTO public.ride_colleges (name, city, state) VALUES ('KL University', 'Vijayawada', 'AP') RETURNING id`);
const colId = colRes.rows[0].id;
await db.exec(`SET request.jwt.claim.sub = '${custId}';`);
const cvRes = await db.query(`SELECT public.submit_college_verification('${colId}', 'KLU123', 's@klu.edu.in', NULL) AS res`);
const cvId = cvRes.rows[0].res.verification_id;
await assert.rejects(() => db.exec(`SELECT public.review_college_verification('${cvId}', 'approved', NULL);`), /FORBIDDEN_ROLE/);
await db.exec(`SET request.jwt.claim.sub = '${adminId}';`);
await db.exec(`SELECT public.review_college_verification('${cvId}', 'approved', 'Valid ID');`);
await db.exec(`SELECT public.revoke_college_verification('${cvId}', 'Graduated');`);
console.log('PASS: College verification submission, approval, revocation, and unauthorized rejection verified');

await db.exec(`INSERT INTO public.ride_documents (owner_id, doc_category, file_path, file_name, mime_type, file_size, status, expires_at) VALUES ('${custId}', 'insurance', '${custId}/insurance/exp.pdf', 'exp.pdf', 'application/pdf', 1024, 'approved', CURRENT_DATE - 1);`);
const expRes = await db.query(`SELECT public.check_ride_document_expiries() AS res`);
assert.equal(expRes.rows[0].res.expired, 1);
console.log('PASS: Expired document automatically marked expired');

await db.exec(`UPDATE public.ride_reviewers SET is_active = false, revoked_at = now() WHERE user_id = '${adminId}';`);
await assert.rejects(() => db.exec(`SELECT public.review_ride_document('${docId}', 'rejected', 'Test');`), /FORBIDDEN_ROLE/);
console.log('PASS: Revoked reviewer loses access');

assert.equal((await db.query('SELECT public.get_pending_ride_verifications() AS q')).rows[0].q, null);
assert.equal((await db.query(`SELECT * FROM public.get_ride_verification_history('${custId}')`)).rows.length, 0);
await assert.rejects(() => db.exec("SELECT private.require_ridemate_enabled('public')"), /FEATURE_DISABLED/);
assert.equal((await db.query("SELECT private.ride_access_allowed() AS ok")).rows[0].ok, false);
console.log('PASS: Reviewer queue, audit and public ride gates');
await db.close();
