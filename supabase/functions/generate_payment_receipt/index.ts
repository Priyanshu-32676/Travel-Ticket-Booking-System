import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { renderReceipt } from '../_shared/paymentReceiptPdf.ts';
import { json } from '../_shared/razorpay.ts';

function matches(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (!x.length || x.length !== y.length) return false;
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// The scheduler sends the Vault secret. RECEIPT_WORKER_SECRET is optional and, when set to
// the same value, also lets the capture handler start the worker without waiting a minute.
Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const provided = req.headers.get('x-receipt-worker-secret') || '';
  if (provided.length < 32 || provided.length > 256) return json({ error: 'UNAUTHORIZED' }, 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  if (!matches(provided, Deno.env.get('RECEIPT_WORKER_SECRET') || '')) {
    const { data: allowed, error: checkError } = await admin.rpc('check_receipt_worker_secret', { p_secret: provided });
    if (checkError) return json({ error: 'AUTH_CHECK_FAILED' }, 503);
    if (allowed !== true) return json({ error: 'UNAUTHORIZED' }, 401);
  }
  const { data: rows, error } = await admin.rpc('claim_payment_receipts', { p_limit: 1 });
  if (error) return json({ error: 'CLAIM_FAILED' }, 503);
  let completed = 0;
  for (const row of rows || []) {
    try {
      const { data: payment, error: paymentError } = await admin.from('payments')
        .select('booking_id,customer_id,status,gateway_provider').eq('id', row.payment_id).single();
      if (paymentError || !payment || payment.status !== 'verified' || payment.gateway_provider !== 'razorpay') throw new Error('INVALID_PAYMENT');
      let logo: Uint8Array | undefined;
      if (row.snapshot.logoPath) {
        const { data } = await admin.storage.from('agency-assets').download(row.snapshot.logoPath);
        if (data && data.size <= 2 * 1024 * 1024) logo = new Uint8Array(await data.arrayBuffer());
      }
      const path = [payment.customer_id, payment.booking_id, row.payment_id, 'receipt.pdf'].join('/');
      const bytes = await renderReceipt(row.snapshot, logo);
      const { error: uploadError } = await admin.storage.from('payment-receipts')
        .upload(path, bytes, { contentType: 'application/pdf', upsert: false });
      let size = bytes.length;
      if (uploadError) {
        // A previous lease may have uploaded the immutable file before finishing the DB update.
        const { data: existing } = await admin.storage.from('payment-receipts').download(path);
        if (!existing || existing.type !== 'application/pdf') throw new Error('UPLOAD_FAILED');
        size = existing.size;
      }
      const { data: done, error: finishError } = await admin.rpc('finish_payment_receipt',
        { p_id: row.id, p_lease: row.lease_token, p_path: path, p_size: size });
      if (finishError) throw new Error('FINISH_FAILED');
      if (done) completed++;
    } catch {
      await admin.rpc('retry_payment_receipt', { p_id: row.id, p_lease: row.lease_token });
    }
  }
  return json({ completed });
});
