import { AUTH_STUB } from './auth_stub.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';

const db = new PGlite({extensions:{postgis}});
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb DEFAULT '{}');
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  ${AUTH_STUB}
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
  CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,owner uuid,created_at timestamptz DEFAULT now());
  CREATE PUBLICATION supabase_realtime;
`);
for (const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())
  await db.exec(fs.readFileSync(path.join('supabase/migrations',file),'utf8'));
const customer='11111111-1111-1111-1111-111111111111', admin='22222222-2222-2222-2222-222222222222';
const booking='33333333-3333-3333-3333-333333333333', quote='44444444-4444-4444-4444-444444444444';
const payment='55555555-5555-5555-5555-555555555555';
await db.exec(`
  INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES
    ('${customer}','customer@example.test',now(),'{"full_name":"Test Customer"}'),
    ('${admin}','admin@example.test',now(),'{"full_name":"Test Admin"}');
  INSERT INTO public.bookings(id,booking_reference,customer_id,travel_type,source,destination,journey_date,passenger_count)
    VALUES('${booking}','TEST-BOOKING','${customer}','Train','A','B',current_date,1);
  INSERT INTO public.quotations(id,booking_id,amount,currency,valid_until,created_by)
    VALUES('${quote}','${booking}',100,'INR',now()+interval '1 day','${admin}');
  INSERT INTO public.payments(id,booking_id,quotation_id,customer_id,amount,currency,utr_number,status,gateway_provider,verified_at)
    VALUES('${payment}','${booking}','${quote}','${customer}',100,'INR','pay_TEST123','verified','razorpay',now());
  INSERT INTO public.payment_receipts(payment_id,file_path,file_name,mime_type,file_size)
    VALUES('${payment}','legacy/test.pdf','test.pdf','application/pdf',100);
`);
const queue = (amount=10000) => db.query(`SELECT public.queue_historical_receipt('${payment}','pay_TEST123',${amount},'INR','2026-12-01T00:00:00Z','upi') AS result`);
await assert.rejects(()=>queue(9999),/PAYMENT_MISMATCH/);
assert.equal((await queue()).rows[0].result,'queued');
assert.equal((await queue()).rows[0].result,'already_registered');
const state=await db.query(`SELECT d.id,d.legacy_reissue,d.snapshot,r.file_path FROM public.signed_receipt_documents d
  JOIN public.historical_receipt_jobs j ON j.document_id=d.id JOIN public.payment_receipts r ON r.id=j.original_receipt_id`);
assert.equal(state.rows.length,1);
assert.equal(state.rows[0].file_path,'legacy/test.pdf');
assert.equal(state.rows[0].legacy_reissue,true);
assert.equal(state.rows[0].snapshot.paidAt,'2026-12-01T00:00:00+00:00');
assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.historical_receipt_events`)).rows[0].n,1);
await db.exec('SET ROLE authenticated');
await assert.rejects(()=>db.query(`SELECT public.scan_historical_receipts(NULL,5)`),/permission denied/);
await db.exec('RESET ROLE');
console.log('Historical receipt validation, preservation, idempotency and access checks passed.');
await db.close();
