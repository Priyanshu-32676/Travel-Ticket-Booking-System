import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { renderSignedReceipt } from '../_shared/signedReceiptPdf.ts';
import { loadSigner, sha256, verifyRecord } from '../_shared/receiptCrypto.ts';
import { json, razorpay } from '../_shared/razorpay.ts';

function matches(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (!x.length || x.length !== y.length) return false;
  let diff = 0; for (let i=0;i<x.length;i++) diff |= x[i]^y[i]; return diff === 0;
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
  try {
    const signer = await loadSigner(Deno.env.get('RECEIPT_SIGNING_PRIVATE_KEY') || '',
      Deno.env.get('RECEIPT_SIGNING_PUBLIC_KEY') || '',Deno.env.get('RECEIPT_SIGNING_KEY_ID') || '');
    const { error: keyError } = await admin.rpc('register_receipt_key',{p_id:signer.id,p_spki:signer.publicKey});
    if (keyError) throw new Error('KEY_REGISTRY_FAILED');
    const { data: rows, error } = await admin.rpc('claim_signed_documents',{p_limit:1});
    if (error) throw new Error('CLAIM_FAILED');
    let completed = 0;
    for (const row of rows || []) {
      let phase = 'payment_check';
      try {
        const { data: payment, error: paymentError } = await admin.from('payments')
          .select('status,gateway_provider,utr_number,amount,currency').eq('id',row.payment_id).single();
        const {data:historical,error:historyError} = await admin.from('historical_receipt_jobs')
          .select('document_id').eq('document_id',row.id).maybeSingle();
        if (historyError || paymentError || payment?.status !== 'verified' ||
          (row.document_type === 'payment' && !row.legacy_reissue && !historical && payment.gateway_provider !== 'razorpay')) throw new Error('INVALID_PAYMENT');
        if (row.legacy_reissue || historical) {
          if (!/^pay_[A-Za-z0-9]+$/.test(payment.utr_number || '')) throw new Error('INVALID_PAYMENT');
          const captured = await razorpay('payments/' + payment.utr_number);
          if (captured.id !== payment.utr_number || captured.captured !== true ||
            !['captured','refunded'].includes(captured.status) || captured.amount !== Math.round(Number(payment.amount)*100) ||
            captured.currency !== payment.currency) throw new Error('PAYMENT_MISMATCH');
        }
        if (row.document_type === 'refund') {
          const { data: refund, error: refundError } = await admin.from('refund_cases').select('status,approved_paise')
            .eq('id',row.refund_case_id).single();
          if (refundError || refund?.status !== 'REFUNDED' || Number(refund.approved_paise) !== Number(row.amount_paise))
            throw new Error('INVALID_REFUND');
        }
        phase = 'render_pdf';
        const signedAt = row.signed_at ? new Date(row.signed_at).toISOString() : new Date().toISOString();
        const keyId = row.key_id || signer.id;
        const path = 'signed/' + row.id + '/' + row.receipt_number + '.pdf';
        let bytes: Uint8Array | undefined;
        if (row.pdf_hash) {
          const { data: key } = await admin.from('receipt_signing_keys').select('public_spki').eq('key_id',keyId).single();
          if (!key || !await verifyRecord(row,row.signature,key.public_spki)) throw new Error('STAGED_DOCUMENT_MISMATCH');
          // Recover the exact original if an earlier upload succeeded before the lease finished.
          const {data:stored} = await admin.storage.from('payment-receipts').download(path);
          if (stored) {
            bytes = new Uint8Array(await stored.arrayBuffer());
            if (await sha256(bytes) !== row.pdf_hash) throw new Error('STAGED_DOCUMENT_MISMATCH');
          }
        }
        if (!bytes) bytes = await renderSignedReceipt(row.document_type,row.snapshot,{
          receiptNumber:row.receipt_number,token:row.verification_token,signedAt,keyId
        });
        phase = 'hash_pdf';
        const hash = await sha256(bytes);
        if (row.pdf_hash) {
          if (hash !== row.pdf_hash) throw new Error('STAGED_DOCUMENT_MISMATCH');
        } else {
          phase = 'sign_payload';
          const record = {...row,signed_at:signedAt,key_id:keyId,pdf_hash:hash};
          const signature = await signer.sign(record);
          if (!await verifyRecord(record,signature,signer.publicKey)) throw new Error('SIGNATURE_FAILED');
          phase = 'stage_signature';
          const { data: staged, error: stageError } = await admin.rpc('stage_signed_document',{
            p_id:row.id,p_lease:row.lease_token,p_hash:hash,p_signature:signature,p_key:keyId,p_signed:signedAt
          });
          if (stageError || !staged) throw new Error('STAGE_FAILED');
        }
        phase = 'storage_upload';
        const { error: uploadError } = await admin.storage.from('payment-receipts')
          .upload(path,bytes,{contentType:'application/pdf',upsert:false});
        if (uploadError) {
          const { data: existing } = await admin.storage.from('payment-receipts').download(path);
          if (!existing || await sha256(new Uint8Array(await existing.arrayBuffer())) !== hash) throw new Error('UPLOAD_FAILED');
        }
        phase = 'issue_record';
        const { data: done, error: finishError } = await admin.rpc('finish_signed_document',{
          p_id:row.id,p_lease:row.lease_token,p_path:path,p_size:bytes.length
        });
        if (finishError || !done) throw new Error('FINISH_FAILED');
        completed++;
      } catch (error) {
        await admin.rpc('retry_signed_document',{p_id:row.id,p_lease:row.lease_token});
        const detail = error instanceof Error && ['UNSUPPORTED_RECEIPT_CHARACTER','SIGNATURE_FAILED',
          'STAGE_FAILED','STAGED_DOCUMENT_MISMATCH','INVALID_SIGNING_RECORD'].includes(error.message) ? ':' + error.message : '';
        await admin.from('receipt_document_events').insert({document_id:row.id,action:'issuance_failure',reason:phase+detail});
      }
    }
    return json({completed});
  } catch { return json({error:'RECEIPT_WORKER_UNAVAILABLE'},503); }
});
