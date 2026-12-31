import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { json, razorpay } from '../_shared/razorpay.ts';
import { sha256, verifyRecord } from '../_shared/receiptCrypto.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async req => {
  if (req.method !== 'POST') return json({error:'METHOD_NOT_ALLOWED'},405);
  const secret = req.headers.get('x-receipt-worker-secret') || '';
  if (secret.length < 32 || secret.length > 256) return json({error:'UNAUTHORIZED'},401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const {data:allowed,error:authError} = await admin.rpc('check_receipt_worker_secret',{p_secret:secret});
  if (authError || !allowed) return json({error:'UNAUTHORIZED'},401);
  let body;
  try { body = await req.json(); } catch { return json({error:'INVALID_INPUT'},400); }
  if (!body || !['dry-run','queue','verify'].includes(body.mode) ||
    (body.after != null && (typeof body.after !== 'string' || !uuid.test(body.after))))
    return json({error:'INVALID_INPUT'},400);
  // Small pages keep gateway lookups and Edge execution bounded.
  const {data:rows,error} = await admin.rpc('scan_historical_receipts',{p_after:body.after || null,p_limit:5});
  if (error || !rows) return json({error:'SCAN_FAILED'},503);
  const counts: Record<string,number> = {};
  for (const row of rows) {
    let outcome = 'skipped', reason = '';
    if (body.mode === 'verify') {
      try {
        const {data:doc,error:docError} = await admin.from('signed_receipt_documents').select('*')
          .eq('payment_id',row.id).eq('document_type','payment').eq('state','issued').maybeSingle();
        if (docError) throw new Error('LOOKUP_FAILED');
        if (!doc) reason = 'no_issued_document';
        else {
          const [{data:blob,error:storageError},{data:key,error:keyError}] = await Promise.all([
            admin.storage.from('payment-receipts').download(doc.file_path),
            admin.from('receipt_signing_keys').select('public_spki').eq('key_id',doc.key_id).single()
          ]);
          if (storageError || keyError || !blob || !key) throw new Error('DOCUMENT_UNAVAILABLE');
          const hash = await sha256(new Uint8Array(await blob.arrayBuffer()));
          if (hash !== doc.pdf_hash || !await verifyRecord(doc,doc.signature,key.public_spki)) {
            outcome = 'failed'; reason = 'integrity_or_signature_mismatch';
          } else { outcome = 'verified'; reason = 'pdf_and_signature'; }
        }
      } catch { outcome = 'failed'; reason = 'verification_unavailable'; }
    } else if (row.has_document) reason = 'already_registered';
    else if (row.status !== 'verified') reason = 'not_verified';
    else if (row.gateway_provider && row.gateway_provider !== 'razorpay') reason = 'unsupported_provider';
    else if (!/^pay_[A-Za-z0-9]+$/.test(row.reference || '')) reason = 'no_gateway_reference';
    else if (!Number.isSafeInteger(Number(row.amount_paise)) || Number(row.amount_paise)<=0) reason = 'invalid_amount';
    else {
      try {
        const payment = await razorpay('payments/' + row.reference);
        if (payment.id !== row.reference || payment.captured !== true || !['captured','refunded'].includes(payment.status) ||
          payment.amount !== Number(row.amount_paise) || payment.currency !== row.currency ||
          !Number.isSafeInteger(payment.created_at) || payment.created_at<=0) reason = 'gateway_mismatch';
        else if (body.mode === 'dry-run') { outcome = 'eligible'; reason = 'capture_verified'; }
        else {
          const {data:result,error:queueError} = await admin.rpc('queue_historical_receipt',{
            p_payment:row.id,p_reference:payment.id,p_amount:payment.amount,p_currency:payment.currency,
            p_paid_at:new Date(payment.created_at*1000).toISOString(),p_method:payment.method || null
          });
          if (queueError) throw new Error('QUEUE_FAILED');
          outcome = result === 'queued' ? 'queued' : 'skipped'; reason = result;
        }
      } catch { outcome = 'failed'; reason = 'gateway_or_queue_unavailable'; }
    }
    const key = outcome + ':' + reason;
    counts[key] = (counts[key] || 0)+1;
    if (body.mode === 'queue' && ['skipped','failed'].includes(outcome) && reason !== 'already_registered') {
      const {error:logError} = await admin.rpc('record_historical_receipt_result',{
        p_payment:row.id,p_outcome:outcome,p_reason:reason
      });
      if (logError) return json({error:'AUDIT_FAILED'},503);
    }
  }
  return json({scanned:rows.length,counts,next:rows.length === 5 ? rows[rows.length-1].id : null});
});
