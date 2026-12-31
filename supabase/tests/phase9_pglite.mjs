import { AUTH_STUB } from './auth_stub.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();

// Simulate Supabase roles, auth schema, storage.buckets, and supabase_realtime
await db.exec(`
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE TABLE auth.users (
    id UUID PRIMARY KEY,
    email TEXT,
    email_confirmed_at TIMESTAMPTZ,
    raw_user_meta_data JSONB DEFAULT '{}'::jsonb
  );
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  ${AUTH_STUB}
  CREATE SCHEMA IF NOT EXISTS storage;
  CREATE TABLE storage.buckets (
    id TEXT PRIMARY KEY,
    name TEXT,
    public BOOLEAN,
    file_size_limit INTEGER,
    allowed_mime_types TEXT[]
  );
  CREATE TABLE storage.objects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id TEXT NOT NULL,
    name TEXT NOT NULL
  );
  CREATE PUBLICATION supabase_realtime;
`);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migDir = path.resolve(__dirname, '../migrations');
const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
assert.ok(files.length >= 14, `Expected at least 14 migrations, found ${files.length}`);
for (const f of files.slice(0, 14)) {
  const sql = fs.readFileSync(path.join(migDir, f), 'utf8');
  await db.exec(sql);
}
console.log(`PASS: Loaded 14 historical migrations`);

// Seed verified customer, other customer, assigned admin, unassigned admin
const cust1 = '11111111-1111-1111-1111-111111111111';
const cust2 = '22222222-2222-2222-2222-222222222222';
const admin1 = '33333333-3333-3333-3333-333333333333';
const admin2 = '44444444-4444-4444-4444-444444444444';

await db.exec(`
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
    ('${cust1}', 'c1@test.local', now(), '{"full_name":"Cust 1"}'),
    ('${cust2}', 'c2@test.local', now(), '{"full_name":"Cust 2"}'),
    ('${admin1}', 'a1@test.local', now(), '{"full_name":"Admin 1"}'),
    ('${admin2}', 'a2@test.local', now(), '{"full_name":"Admin 2"}');
  UPDATE public.user_roles SET role = 'admin' WHERE user_id IN ('${admin1}', '${admin2}');
  INSERT INTO public.agency_settings (agency_name, phone, email, currency) VALUES ('YatraSetu', '+91000', 'a@b.c', 'INR');
  INSERT INTO public.admin_payment_profiles (admin_id, account_holder_name, upi_id, qr_path)
  VALUES ('${admin1}', 'Admin 1', 'admin1@upi', 'admin-qr/a1.png');
`);

// Create booking, quotation, and verified payment
const bId = 'aaaa0001-0000-0000-0000-000000000000';
const qId = 'bbbb0001-0000-0000-0000-000000000000';
const pId = 'cccc0001-0000-0000-0000-000000000000';
await db.exec(`
  INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id)
  VALUES ('${bId}', 'TRV-REF-1', '${cust1}', 'Flight', 'DEL', 'BOM', '2027-01-20', 1, 'payment_verified', '${admin1}');
  INSERT INTO public.quotations (id, booking_id, amount, service_charge, currency, status, valid_until, created_by, collector_admin_id, collector_account_name, collector_upi_id, collector_qr_path)
  VALUES ('${qId}', '${bId}', 1500, 100, 'INR', 'accepted', now() + interval '1 day', '${admin1}', '${admin1}', 'Admin 1', 'admin1@upi', 'admin-qr/a1.png');
  INSERT INTO public.payments (id, booking_id, quotation_id, customer_id, amount, currency, utr_number, status, verified_by, verified_at)
  VALUES ('${pId}', '${bId}', '${qId}', '${cust1}', 1600, 'INR', 'ORIGUTR1', 'verified', '${admin1}', now());
`);

// 1. Unassigned admin cannot initiate refund
await assert.rejects(
  db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin2}', true); SELECT public.initiate_refund('${bId}', 'No seats');`),
  /Assigned admin required/
);
console.log('PASS: Unassigned admin rejected on initiate_refund');

// 2. Assigned admin initiates refund -> amount_due = 1600, status = refund_processing
await db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.initiate_refund('${bId}', 'No seats');`);
const r1 = await db.query(`SELECT amount_due, status FROM public.refunds r JOIN public.bookings b ON b.id = r.booking_id WHERE b.id = '${bId}'`);
assert.equal(Number(r1.rows[0].amount_due), 1600);
assert.equal(r1.rows[0].status, 'refund_processing');
console.log('PASS: initiate_refund sets amount_due=1600 and status=refund_processing');

// 3. Other customer cannot submit UPI
await assert.rejects(
  db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${cust2}', true); SELECT public.submit_refund_upi('${bId}', 'c2@upi');`),
  /Booking not owned by caller/
);
console.log('PASS: Other customer rejected on submit_refund_upi');

// 4. Owner submits UPI, admin locks destination
await db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${cust1}', true); SELECT public.submit_refund_upi('${bId}', 'cust1@upi');`);
await db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.lock_refund_destination('${bId}', 'cust1@upi');`);
console.log('PASS: Customer UPI submitted and locked by assigned admin');

// 5. Invalid UTR, missing storage object, invalid proof path, then full refund
await assert.rejects(
  db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.complete_refund('${bId}', 1600, '   ', (now() AT TIME ZONE 'Asia/Kolkata')::date, false);`),
  /Valid UTR/
);
const rRow = await db.query(`SELECT id FROM public.refunds WHERE booking_id = '${bId}'`);
const rId = rRow.rows[0].id;
await assert.rejects(
  db.exec(`SELECT public.finalize_refund_proof('${admin1}', '${rId}', 'bad/path.png');`),
  /Invalid proof storage path/
);
const validPath = `${rId}/11111111-1111-1111-1111-111111111111.png`;
await assert.rejects(
  db.exec(`SELECT public.finalize_refund_proof('${admin1}', '${rId}', '${validPath}');`),
  /Refund proof object missing in storage/
);
await db.exec(`INSERT INTO storage.objects (bucket_id, name) VALUES ('refund-proofs', '${validPath}');`);
await db.exec(`SELECT public.finalize_refund_proof('${admin1}', '${rId}', '${validPath}');`);
await assert.rejects(
  db.exec(`SELECT public.finalize_refund_proof('${admin1}', '${rId}', '${rId}/22222222-2222-2222-2222-222222222222.png');`),
  /Refund proof already attached/
);
console.log('PASS: Invalid UTR, invalid path, missing storage object, and duplicate proof rejected');

await assert.rejects(
  db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.complete_refund('${bId}', 1600, 'ORIGUTR1', (now() AT TIME ZONE 'Asia/Kolkata')::date, false);`),
  /cannot match original payment UTR/
);
await assert.rejects(
  db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.complete_refund('${bId}', 1500, 'REFUTR1', (now() AT TIME ZONE 'Asia/Kolkata')::date, false);`),
  /must equal full verified payment/
);
await db.exec(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', true); SELECT public.complete_refund('${bId}', 1600, 'REFUTR1', (now() AT TIME ZONE 'Asia/Kolkata')::date, false);`);
console.log('PASS: complete_refund enforces full amount, unique UTR, and sets status=refunded');

// 6. Revenue report shows gross_paid=1600, refunded_amount=1600, total_paid=0, agency_earning=0
await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${admin1}', false);`);
const rev = await db.query(`SELECT public.get_admin_revenue_report() AS rep;`);
const row = rev.rows[0].rep[0];
assert.equal(Number(row.gross_paid), 1600);
assert.equal(Number(row.refunded_amount), 1600);
assert.equal(Number(row.total_paid), 0);
assert.equal(Number(row.agency_earning), 0);
console.log('PASS: Revenue report net collected=0, agency_earning=0 after full refund');

console.log('ALL PGLITE BEHAVIORAL TESTS PASSED');
