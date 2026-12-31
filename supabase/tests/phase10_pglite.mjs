import { AUTH_STUB } from './auth_stub.mjs';
import { postgis } from '@electric-sql/pglite-postgis';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

async function setupDb() {
  const db = new PGlite({ extensions: { postgis } });
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ, raw_user_meta_data JSONB DEFAULT '{}'::jsonb);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid; $$ LANGUAGE sql STABLE;
  ${AUTH_STUB}
    CREATE TABLE IF NOT EXISTS storage.buckets (id TEXT PRIMARY KEY, name TEXT, public BOOLEAN DEFAULT false, file_size_limit INTEGER, allowed_mime_types TEXT[]);
    CREATE TABLE IF NOT EXISTS storage.objects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id TEXT, name TEXT, owner UUID, created_at TIMESTAMPTZ DEFAULT now());
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE PUBLICATION supabase_realtime;
  `);

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.includes('20261231090000_direct_payment_and_email_outbox.sql'), 'Missing Phase 10 migration');
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.exec(sql);
  }
  return { db, files };
}

const { db, files } = await setupDb();
console.log(`Loaded ${files.length} migrations in PGlite.`);

// Seed verified customer & admin
const custId = '11111111-1111-1111-1111-111111111111';
const otherCustId = '22222222-2222-2222-2222-222222222222';
const adminId = '33333333-3333-3333-3333-333333333333';
await db.exec(`
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    ('${custId}', 'cust@example.com', now()),
    ('${otherCustId}', 'other@example.com', now()),
    ('${adminId}', 'admin@example.com', now());
  INSERT INTO public.profiles (id, full_name, phone) VALUES
    ('${custId}', 'Customer One', '9999999991'),
    ('${otherCustId}', 'Customer Two', '9999999992'),
    ('${adminId}', 'Admin One', '9999999993')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES
    ('${custId}', 'customer'),
    ('${otherCustId}', 'customer'),
    ('${adminId}', 'admin')
  ON CONFLICT (user_id) DO NOTHING;
`);

// 1. Create booking & quotation (quotation_sent)
const bId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const qId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
await db.exec(`
  INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id)
  VALUES ('${bId}', 'YS-P10-001', '${custId}', 'Flight', 'NDLS', 'MMCT', CURRENT_DATE + 10, 1, 'quotation_sent', '${adminId}');
  INSERT INTO public.quotations (id, booking_id, amount, service_charge, currency, status, valid_until, created_by, collector_admin_id, collector_upi_id)
  VALUES ('${qId}', '${bId}', 1000, 100, 'INR', 'sent', now() + interval '2 days', '${adminId}', '${adminId}', 'admin@upi');
`);

// 2. Test direct payment without prior accept_quotation
await db.exec(`
  SELECT private.finalize_payment_submission('${custId}', '${bId}', '${qId}', 1100, 'INR', 'UTRDIRECT1001', 'receipts/r1.pdf', 'r1.pdf', 'application/pdf', 1024);
`);
const resB = await db.query(`SELECT status FROM public.bookings WHERE id = '${bId}'`);
const resQ = await db.query(`SELECT status, accepted_at IS NOT NULL AS has_acc FROM public.quotations WHERE id = '${qId}'`);
assert.equal(resB.rows[0].status, 'receipt_submitted');
assert.equal(resQ.rows[0].status, 'accepted');
assert.equal(resQ.rows[0].has_acc, true);
console.log('PASS: Direct quotation payment without prior acceptance');

// 3. Duplicate payment / UTR prevention
await assert.rejects(
  () => db.exec(`SELECT private.finalize_payment_submission('${custId}', '${bId}', '${qId}', 1100, 'INR', 'UTRDIRECT1001', 'receipts/r2.pdf', 'r2.pdf', 'application/pdf', 1024);`),
  /./
);
console.log('PASS: Duplicate payment/UTR rejected');

// 4. Unauthorized customer, incorrect amount, expired quotation
const b2Id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaab';
const q2Id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbc';
await db.exec(`
  INSERT INTO public.bookings (id, booking_reference, customer_id, travel_type, source, destination, journey_date, passenger_count, status, assigned_admin_id)
  VALUES ('${b2Id}', 'YS-P10-002', '${custId}', 'Flight', 'NDLS', 'MMCT', CURRENT_DATE + 10, 1, 'quotation_sent', '${adminId}');
  INSERT INTO public.quotations (id, booking_id, amount, service_charge, currency, status, valid_until, created_by, collector_admin_id, collector_upi_id)
  VALUES ('${q2Id}', '${b2Id}', 500, 50, 'INR', 'sent', now() + interval '1 day', '${adminId}', '${adminId}', 'admin@upi');
`);
await assert.rejects(
  () => db.exec(`SELECT private.finalize_payment_submission('${otherCustId}', '${b2Id}', '${q2Id}', 550, 'INR', 'UTROTHER1', 'receipts/r3.pdf', 'r3.pdf', 'application/pdf', 1024);`),
  /./
);
await assert.rejects(
  () => db.exec(`SELECT private.finalize_payment_submission('${custId}', '${b2Id}', '${q2Id}', 500, 'INR', 'UTRAMT1', 'receipts/r3.pdf', 'r3.pdf', 'application/pdf', 1024);`),
  /./
);
await db.exec(`UPDATE public.quotations SET valid_until = now() - interval '1 hour' WHERE id = '${q2Id}'`);
await assert.rejects(
  () => db.exec(`SELECT private.finalize_payment_submission('${custId}', '${b2Id}', '${q2Id}', 550, 'INR', 'UTREXP1', 'receipts/r3.pdf', 'r3.pdf', 'application/pdf', 1024);`),
  /./
);
console.log('PASS: Unauthorized customer, incorrect amount, and expired quotation rejected');

// 5. All 11 email event triggers + duplicate idempotency + stuck job recovery + RLS
const statuses = ['request_submitted', 'quotation_sent', 'receipt_submitted', 'payment_verified', 'payment_rejected', 'confirmed', 'cancelled', 'refund_processing', 'refunded'];
for (const st of statuses) {
  await db.exec(`INSERT INTO public.booking_status_history (booking_id, old_status, new_status, changed_by) VALUES ('${bId}', NULL, '${st}', '${adminId}')`);
}
await db.exec(`INSERT INTO public.tickets (booking_id, ticket_number, file_path, file_name, uploaded_by, actual_ticket_cost) VALUES ('${bId}', 'PNR123', 'tickets/t1.pdf', 't1.pdf', '${adminId}', 900)`);
await db.exec(`UPDATE public.tickets SET ticket_number = 'PNR124' WHERE booking_id = '${bId}'`);

const evRows = await db.query(`SELECT DISTINCT event_type FROM public.email_outbox`);
assert.equal(evRows.rows.length, 11, `Expected 11 distinct email events, got ${evRows.rows.length}`);
console.log('PASS: All 11 email event triggers enqueued');

// Idempotency
await db.exec(`SELECT private.enqueue_email_event('BOOKING_CONFIRMED', '${bId}', '${custId}', 'ref1', 'idem-key-1')`);
await db.exec(`SELECT private.enqueue_email_event('BOOKING_CONFIRMED', '${bId}', '${custId}', 'ref1', 'idem-key-1')`);
const idemCount = await db.query(`SELECT count(*)::int AS c FROM public.email_outbox WHERE idempotency_key = 'idem-key-1'`);
assert.equal(idemCount.rows[0].c, 1);
console.log('PASS: Email outbox duplicate prevention');

// Stuck job recovery
await db.exec(`UPDATE public.email_outbox SET status = 'processing', next_retry_at = now() - interval '10 minutes' WHERE idempotency_key = 'idem-key-1'`);
const claimed = await db.query(`SELECT * FROM public.claim_email_outbox_batch(50, 5)`);
assert.ok(claimed.rows.some((r) => r.idempotency_key === 'idem-key-1'));
console.log('PASS: Stuck email job recovery & atomic claiming');

// RLS / permissions check
const priv = await db.query(`SELECT has_table_privilege('authenticated', 'public.email_outbox', 'SELECT') AS auth_sel, has_table_privilege('anon', 'public.email_outbox', 'SELECT') AS anon_sel`);
assert.equal(priv.rows[0].auth_sel, false);
assert.equal(priv.rows[0].anon_sel, false);
console.log('PASS: Email outbox RLS and permissions enforced');
