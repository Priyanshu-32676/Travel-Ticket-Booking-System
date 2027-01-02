import { AUTH_STUB } from '../supabase/tests/auth_stub.mjs';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const db = new PGlite({ extensions: { postgis } });
await db.exec(`CREATE PUBLICATION supabase_realtime; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE SCHEMA storage;
  CREATE TABLE auth.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}');
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
${AUTH_STUB}
  CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz DEFAULT now());`);
for (const f of (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(await readFile(join('supabase/migrations', f), 'utf8'));
}
const customer = '00000000-0000-4000-8000-000000000001', other = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003', booking = '00000000-0000-4000-8000-000000000004';
const quote = '00000000-0000-4000-8000-000000000005', unpaid = '00000000-0000-4000-8000-000000000006';
await db.exec(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  ('${customer}','c@example.invalid',now()),('${other}','o@example.invalid',now()),('${admin}','a@example.invalid',now());
  UPDATE public.user_roles SET role='admin' WHERE user_id='${admin}';
  INSERT INTO public.bookings(id,customer_id,assigned_admin_id,travel_type,source,destination,journey_date,passenger_count,status)
    VALUES ('${booking}','${customer}','${admin}','Train','A','B','2027-02-01',1,'payment_pending'),
           ('${unpaid}','${customer}','${admin}','Train','A','B','2027-02-02',1,'payment_pending');
  INSERT INTO public.quotations(id,booking_id,amount,service_charge,currency,status,valid_until,created_by)
    VALUES ('${quote}','${booking}',100,10,'INR','accepted',now()+interval '1 day','${admin}');`);
const query = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const manage = async (actor, action, data, evidence = {}) => (await query(
  'SELECT public.manage_refund_case($1,$2,$3::jsonb,$4::jsonb) AS result',
  [actor, action, JSON.stringify(data), JSON.stringify(evidence)])).result;
await query(`SELECT public.reserve_razorpay_order('${customer}','${booking}','${quote}')`);
await db.exec("UPDATE public.razorpay_orders SET gateway_order_id='order_refundtest',state='ready'");
await query("SELECT public.record_captured_razorpay_payment('order_refundtest','pay_refundtest',11000,'INR','upi',now())");
await assert.rejects(() => manage(other, 'request', { booking_id: booking, reason: 'booking_failed', detail: 'Test' }));
const investigation = await manage(customer, 'request', { booking_id: unpaid, reason: 'debit_reported', detail: 'Debit reported' });
assert.equal(investigation.status, 'AWAITING_RECONCILIATION');
await assert.rejects(() => manage(admin, 'approve', { id: investigation.id, amount_paise: 100, policy_confirmed: true, remarks: 'Reviewed' }));
const c = await manage(admin, 'admin_request', { booking_id: booking, reason: 'booking_failed', detail: 'Ticket unavailable' });
const evidence = { payment_id: 'pay_refundtest', captured: true, pending_refund: false, refunded_paise: 0 };
await assert.rejects(() => manage(customer, 'approve', { id: c.id, amount_paise: 500, policy_confirmed: true, remarks: 'Reviewed' }, evidence));
await assert.rejects(() => manage(admin, 'approve', { id: c.id, amount_paise: 11001, policy_confirmed: true, remarks: 'Reviewed' }, evidence));
await assert.rejects(() => manage(admin, 'approve', { id: c.id, amount_paise: 500, policy_confirmed: true, remarks: 'Reviewed' }, { ...evidence, pending_refund: true }));
await manage(admin, 'approve', { id: c.id, amount_paise: 5000, policy_confirmed: true, remarks: 'Policy reviewed' }, evidence);
await manage(admin, 'process', { id: c.id, method: 'original' }, evidence);
await assert.rejects(() => manage(admin, 'record_gateway', { id: c.id }, { ...evidence, refund_id: 'rfnd_test', refund_payment_id: 'pay_other', refund_amount: 5000, refund_status: 'processed' }));
const processed = await manage(admin, 'record_gateway', { id: c.id }, { ...evidence, refund_id: 'rfnd_test', refund_payment_id: 'pay_refundtest', refund_amount: 5000, refund_status: 'processed' });
assert.equal(processed.status, 'REFUNDED');
assert.equal((await query("SELECT count(*)::int AS n FROM public.signed_receipt_documents WHERE document_type='refund' AND refund_case_id=$1", [c.id])).n,1);
await db.exec(`INSERT INTO public.quotations(id,booking_id,amount,service_charge,currency,status,valid_until,created_by)
  VALUES ('00000000-0000-4000-8000-000000000007','${unpaid}',100,10,'INR','accepted',now()+interval '1 day','${admin}');`);
await query(`SELECT public.reserve_razorpay_order('${customer}','${unpaid}','00000000-0000-4000-8000-000000000007')`);
await db.exec("UPDATE public.razorpay_orders SET gateway_order_id='order_second',state='ready' WHERE booking_id='" + unpaid + "'");
await query("SELECT public.record_captured_razorpay_payment('order_second','pay_second',11000,'INR','upi',now())");
const secondEvidence = { payment_id: 'pay_second', captured: true, pending_refund: false, refunded_paise: 0 };
await manage(admin, 'reconcile', { id: investigation.id }, secondEvidence);
await manage(admin, 'authorize_external', { id: investigation.id, permitted: true, remarks: 'Approved alternative under policy' });
await manage(customer, 'submit_destination', { id: investigation.id, ciphertext: 'test-ciphertext', mask: 't***@upi' });
await assert.rejects(() => manage(admin, 'approve', { id: investigation.id, amount_paise: 11000, policy_confirmed: false, remarks: 'Review' }, secondEvidence));
await manage(admin, 'approve', { id: investigation.id, amount_paise: 11000, policy_confirmed: true, remarks: 'Policy reviewed' }, secondEvidence);
await assert.rejects(() => manage(admin, 'process', { id: investigation.id, method: 'external', external_permitted: true }, secondEvidence));
await manage(admin, 'verify_destination', { id: investigation.id, verified: true });
await manage(admin, 'process', { id: investigation.id, method: 'external', external_permitted: true }, secondEvidence);
await assert.rejects(() => manage(admin, 'external_complete', { id: investigation.id, utr: 'UTR123456', bank_confirmed: true }, secondEvidence));
await manage(admin, 'proof', { id: investigation.id, path: investigation.id + '/00000000-0000-4000-8000-000000000008.png' });
assert.equal((await manage(admin, 'external_complete', { id: investigation.id, utr: 'UTR123456', bank_confirmed: true }, secondEvidence)).status, 'REFUNDED');
const cancelled = '00000000-0000-4000-8000-000000000009', cancelQuote = '00000000-0000-4000-8000-000000000010';
await db.exec(`INSERT INTO public.bookings(id,customer_id,assigned_admin_id,travel_type,source,destination,journey_date,passenger_count,status)
  VALUES ('${cancelled}','${customer}','${admin}','Train','A','B','2027-02-03',1,'payment_pending');
  INSERT INTO public.quotations(id,booking_id,amount,service_charge,currency,status,valid_until,created_by)
  VALUES ('${cancelQuote}','${cancelled}',100,10,'INR','accepted',now()+interval '1 day','${admin}');`);
await query(`SELECT public.reserve_razorpay_order('${customer}','${cancelled}','${cancelQuote}')`);
await db.exec(`UPDATE public.razorpay_orders SET gateway_order_id='order_cancel',state='ready' WHERE booking_id='${cancelled}'`);
await query("SELECT public.record_captured_razorpay_payment('order_cancel','pay_cancel',11000,'INR','card',now())");
const cancelCase = await manage(customer, 'request', { booking_id: cancelled, reason: 'cancellation', detail: 'Please cancel' });
await assert.rejects(() => manage(customer, 'request', { booking_id: cancelled, reason: 'cancellation', detail: 'Duplicate' }));
const cancelEvidence = { payment_id: 'pay_cancel', captured: true, pending_refund: false, refunded_paise: 0 };
await assert.rejects(() => manage(admin, 'approve', { id: cancelCase.id, amount_paise: 11000, policy_confirmed: true, remarks: 'Reviewed' }, cancelEvidence));
await manage(admin, 'approve', { id: cancelCase.id, amount_paise: 11000, policy_confirmed: true, cancellation_confirmed: true, remarks: 'Policy reviewed' }, cancelEvidence);
assert.equal((await query('SELECT status FROM public.bookings WHERE id=$1', [cancelled])).status, 'cancelled');
await manage(admin, 'process', { id: cancelCase.id, method: 'original' }, cancelEvidence);
await manage(admin, 'record_gateway', { id: cancelCase.id }, { ...cancelEvidence, refund_id: 'rfnd_cancel', refund_payment_id: 'pay_cancel', refund_amount: 11000, refund_status: 'processed' });
assert.equal((await query('SELECT status FROM public.bookings WHERE id=$1', [cancelled])).status, 'refunded');
const legacyBooking = '00000000-0000-4000-8000-000000000011', legacyQuote = '00000000-0000-4000-8000-000000000012';
const legacyPayment = '00000000-0000-4000-8000-000000000013';
await db.exec(`INSERT INTO public.bookings(id,customer_id,assigned_admin_id,travel_type,source,destination,journey_date,passenger_count,status)
  VALUES ('${legacyBooking}','${customer}','${admin}','Train','A','B','2027-02-04',1,'refund_processing');
  INSERT INTO public.quotations(id,booking_id,amount,service_charge,currency,status,valid_until,created_by)
  VALUES ('${legacyQuote}','${legacyBooking}',100,10,'INR','accepted',now()+interval '1 day','${admin}');
  INSERT INTO public.payments(id,booking_id,quotation_id,customer_id,amount,currency,utr_number,status)
  VALUES ('${legacyPayment}','${legacyBooking}','${legacyQuote}','${customer}',110,'INR','LEGACY123','verified');
  INSERT INTO public.refunds(booking_id,payment_id,customer_id,initiated_by,reason,amount_due,refund_upi_id)
  VALUES ('${legacyBooking}','${legacyPayment}','${customer}','${admin}','Legacy test',110,'test@upi');
  SELECT set_config('request.jwt.claim.sub','${admin}',false);`);
assert.equal((await query(`SELECT public.legacy_refund_summary('${legacyBooking}') AS r`)).r.refund_upi_id, 't***@upi');
assert.equal((await query(`SELECT public.lock_legacy_refund('${legacyBooking}','t***@upi') AS r`)).r.refund_upi_id, 't***@upi');
assert.equal((await query('SELECT public.reveal_legacy_refund_destination($1,$2) AS r', [admin, legacyBooking])).r, 'test@upi');
assert.ok(!(await manage(customer, 'list', {})).some(r => 'destination_ciphertext' in r || 'proof_path' in r));
assert.equal((await manage(other, 'list', {})).length, 0);
await db.exec('GRANT USAGE ON SCHEMA auth TO authenticated; SET ROLE authenticated');
await assert.rejects(() => manage(customer, 'list', {}));
await assert.rejects(() => query('SELECT * FROM public.refund_cases'));
await assert.rejects(() => query('SELECT refund_upi_id FROM public.refunds'));
await assert.rejects(() => query("SELECT public.submit_refund_upi('00000000-0000-4000-8000-000000000004', 'test@upi')"));
await assert.rejects(() => query("SELECT public.reveal_legacy_refund_destination('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004')"));
await db.exec('RESET ROLE');
await db.close();
console.log('Refund case authorization, investigations, eligibility, partial approval, provider confirmation and RLS passed.');
