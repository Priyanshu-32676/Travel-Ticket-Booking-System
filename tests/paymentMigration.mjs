import { AUTH_STUB } from '../supabase/tests/auth_stub.mjs';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const db = new PGlite({ extensions: { postgis } });
await db.exec(`
CREATE PUBLICATION supabase_realtime; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE TABLE auth.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text,
  email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
${AUTH_STUB}
CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz default now());
`);
const dir = 'supabase/migrations';
for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
  try { await db.exec(await readFile(join(dir, file), 'utf8')); }
  catch (error) { console.error('Migration failed:', file, error.message); process.exitCode = 1; break; }
}
if (!process.exitCode) {
  const customer = '00000000-0000-4000-8000-000000000001';
  const other = '00000000-0000-4000-8000-000000000002';
  const booking = '00000000-0000-4000-8000-000000000003';
  const quote = '00000000-0000-4000-8000-000000000004';
  await db.exec(`
    INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES
      ('${customer}','customer@example.invalid',now(),'{"full_name":"Test Customer"}'),
      ('${other}','other@example.invalid',now(),'{"full_name":"Other Customer"}');
    INSERT INTO public.bookings(id,customer_id,travel_type,source,destination,journey_date,passenger_count,status)
      VALUES ('${booking}','${customer}','Train','A','B','2027-02-01',1,'payment_pending');
    INSERT INTO public.quotations(id,booking_id,amount,service_charge,currency,status,valid_until,created_by)
      VALUES ('${quote}','${booking}',100,10,'INR','accepted',now()+interval '1 day','${customer}');
  `);
  const query = async sql => (await db.query(sql)).rows[0];
  await assert.rejects(() => query(`SELECT public.reserve_razorpay_order('${other}','${booking}','${quote}')`));
  await db.exec(`UPDATE public.quotations SET status='sent' WHERE id='${quote}';`);
  await assert.rejects(() => query(`SELECT public.reserve_razorpay_order('${customer}','${booking}','${quote}')`));
  await db.exec(`UPDATE public.quotations SET status='accepted' WHERE id='${quote}';`);
  await query(`SELECT public.reserve_razorpay_order('${customer}','${booking}','${quote}')`);
  await db.exec("UPDATE public.razorpay_orders SET gateway_order_id='order_test',state='ready';");
  await assert.rejects(() => query("SELECT public.record_captured_razorpay_payment('order_test','pay_test',100,'INR','upi',now())"));
  const capture = "SELECT public.record_captured_razorpay_payment('order_test','pay_test',11000,'INR','upi',now()) AS result";
  const first = await query(capture), second = await query(capture);
  assert.equal(first.result.payment_id, second.result.payment_id);
  assert.equal((await query('SELECT count(*)::int AS n FROM public.payment_receipts')).n, 1);
  const lease = await query('SELECT id,lease_token FROM public.claim_payment_receipts(1)');
  assert.ok(lease.lease_token);
  assert.equal((await query("SELECT count(*)::int AS n FROM public.claim_payment_receipts(1)")).n, 0);
  await query(`SELECT public.retry_payment_receipt('${lease.id}','${lease.lease_token}')`);
  await db.exec("UPDATE public.payment_receipts SET next_retry_at=now() WHERE generation_state='pending';");
  const retry = await query('SELECT id,lease_token FROM public.claim_payment_receipts(1)');
  await assert.rejects(() => query(`SELECT public.finish_payment_receipt('${retry.id}','${retry.lease_token}','test/receipt.pdf',100)`));
  await query(`SELECT public.retry_payment_receipt('${retry.id}','${retry.lease_token}')`);
  await query("SELECT public.register_receipt_key('yst-test-key','test-public-key')");
  const signed = await query('SELECT id,lease_token,receipt_number FROM public.claim_signed_documents(1)');
  assert.ok(signed.lease_token);
  assert.equal((await query(`SELECT public.stage_signed_document('${signed.id}','${signed.lease_token}',
    '${'a'.repeat(64)}','test-signature','yst-test-key',now()) AS done`)).done,true);
  const signedPath = 'signed/' + signed.id + '/' + signed.receipt_number + '.pdf';
  assert.equal((await query(`SELECT public.finish_signed_document('${signed.id}','${signed.lease_token}','${signedPath}',100) AS done`)).done,true);
  await assert.rejects(() => db.exec(`UPDATE public.signed_receipt_documents SET amount_paise=1 WHERE id='${signed.id}'`));
  await assert.rejects(() => query(`SELECT public.manage_signed_document('${customer}','revoke','${signed.id}','test')`));
  await db.exec(`UPDATE public.user_roles SET role='admin' WHERE user_id='${other}'`);
  const reissue = await query(`SELECT public.manage_signed_document('${other}','reissue','${signed.id}','test reissue') AS result`);
  assert.ok(reissue.result.id);
  await assert.rejects(() => query(`SELECT public.manage_signed_document('${other}','reissue','${signed.id}','duplicate')`));
  await query(`SELECT public.manage_signed_document('${other}','revoke','${signed.id}','test revocation')`);
  const replacement = await query('SELECT id,lease_token,receipt_number FROM public.claim_signed_documents(1)');
  assert.equal(replacement.id,reissue.result.id);
  await query(`SELECT public.retry_signed_document('${replacement.id}','${replacement.lease_token}')`);
  await db.exec(`UPDATE public.signed_receipt_documents SET next_retry_at=now() WHERE id='${replacement.id}'`);
  const replacementRetry = await query('SELECT id,lease_token,receipt_number FROM public.claim_signed_documents(1)');
  assert.equal(replacementRetry.id,replacement.id);
  await query(`SELECT public.stage_signed_document('${replacementRetry.id}','${replacementRetry.lease_token}',
    '${'b'.repeat(64)}','test-signature','yst-test-key',now())`);
  assert.equal((await query(`SELECT public.finish_signed_document('${replacementRetry.id}','${replacementRetry.lease_token}',
    'signed/${replacementRetry.id}/${replacementRetry.receipt_number}.pdf',100) AS done`)).done,true);
  await db.exec(`UPDATE public.user_roles SET role='customer' WHERE user_id='${other}'`);
  await assert.rejects(() => db.exec("UPDATE public.payment_receipts SET snapshot='{}' WHERE generation_state='ready'"));
  await db.exec(`INSERT INTO public.refunds(booking_id,payment_id,customer_id,initiated_by,reason,amount_due,currency)
    VALUES ('${booking}','${first.result.payment_id}','${customer}','${customer}','Test authorized workflow',110,'INR');
    UPDATE public.bookings SET status='refund_processing' WHERE id='${booking}';`);
  await query("SELECT public.sync_razorpay_refund('pay_test',5000,'partial')");
  assert.equal((await query("SELECT gateway_refund_state AS state FROM public.payments WHERE utr_number='pay_test'")).state, 'partial');
  await query("SELECT public.sync_razorpay_refund('pay_test',11000,'refunded')");
  assert.equal((await query("SELECT gateway_refund_state AS state FROM public.payments WHERE utr_number='pay_test'")).state, 'refunded');
  assert.equal((await query(`SELECT status FROM public.bookings WHERE id='${booking}'`)).status, 'refunded');
  const secret = 'a'.repeat(64);
  await db.exec('CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);');
  const allowed = async value => (await query(`SELECT public.check_receipt_worker_secret(${value}) AS ok`)).ok;
  assert.equal(await allowed(`'${secret}'`), false, 'a missing Vault secret must never authorize');
  await db.exec(`INSERT INTO vault.decrypted_secrets VALUES ('receipt_worker_secret','${secret}'); SET ROLE service_role;`);
  assert.equal(await allowed(`'${secret}'`), true);
  assert.equal(await allowed(`'${'b'.repeat(64)}'`), false);
  assert.equal(await allowed("''"), false);
  assert.equal(await allowed('NULL'), false);
  await query(`SELECT booking_id,customer_id,status,gateway_provider FROM public.payments LIMIT 1`);
  await assert.rejects(() => db.exec("UPDATE public.payments SET status='rejected'"));
  await db.exec('RESET ROLE;');
  await db.exec(`GRANT USAGE ON SCHEMA auth TO authenticated; SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${other}',false);`);
  assert.equal((await query("SELECT count(*)::int AS n FROM public.payment_receipts")).n, 0);
  assert.equal((await query("SELECT count(*)::int AS n FROM public.razorpay_payment_attempts")).n, 0);
  await assert.rejects(() => query("SELECT public.claim_payment_receipts(1)"));
  await assert.rejects(() => query("SELECT public.claim_signed_documents(1)"));
  await assert.rejects(() => query("SELECT * FROM public.signed_receipt_documents"));
  await assert.rejects(() => query(`SELECT public.check_receipt_worker_secret('${secret}')`), /permission denied/);
  await db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${customer}',false);`);
  assert.equal((await query("SELECT count(*)::int AS n FROM public.payment_receipts")).n, 1);
  const history = await query("SELECT public.payment_history(false) AS result");
  assert.equal(history.result.total, 1);
  await assert.rejects(() => query("SELECT public.payment_history(true)"));
  await db.exec('RESET ROLE;');
  console.log('Migrations, capture idempotency, amount validation, receipt retry, immutability, refund and RLS checks passed.');
}
await db.close();
