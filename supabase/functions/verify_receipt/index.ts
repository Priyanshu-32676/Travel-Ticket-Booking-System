import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { json } from '../_shared/razorpay.ts';
import { verifyRecord } from '../_shared/receiptCrypto.ts';
import { issuerOn } from '../_shared/brand.ts';

Deno.serve(withCors(async req => {
  if (req.method !== 'POST') return json({error:'METHOD_NOT_ALLOWED'},405);
  const reader = req.body?.getReader();
  if (!reader) return json({error:'INVALID_INPUT'},400);
  const decoder = new TextDecoder(); let raw = '', size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 1024) { await reader.cancel(); return json({error:'INVALID_INPUT'},400); }
    raw += decoder.decode(chunk.value,{stream:true});
  }
  raw += decoder.decode();
  let body;
  try { body = JSON.parse(raw); } catch { return json({error:'INVALID_INPUT'},400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({error:'INVALID_INPUT'},400);
  const token = String(body.token || '').trim();
  const hash = body.pdf_hash == null ? null : String(body.pdf_hash);
  if (!/^(?:[a-f0-9]{64}|YST-RCP-[0-9]{4}(?:[0-9]{4})?-[0-9]{6,})$/.test(token) || (hash !== null && !/^[a-f0-9]{64}$/.test(hash)))
    return json({error:'INVALID_INPUT'},400);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // The last entry is written by Supabase's own gateway. Earlier ones can be invented to get around the limit.
  const ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',').pop() || 'unknown').trim();
  const rateKey = await crypto.subtle.importKey('raw',new TextEncoder().encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC',rateKey,new TextEncoder().encode(ip)));
  const bucket = Array.from(digest,b => b.toString(16).padStart(2,'0')).join('');
  const { data: allowed, error: rateError } = await admin.rpc('receipt_verify_rate',{p_bucket:bucket});
  if (rateError) return json({error:'VERIFICATION_UNAVAILABLE'},503);
  if (!allowed) return json({error:'RATE_LIMITED'},429);
  const numberLookup = token.startsWith('YST-RCP-');
  const { data: row, error } = await admin.from('signed_receipt_documents')
    .select('id,receipt_number,document_type,verification_token,verified_reference,amount_paise,currency,signed_at,key_id,pdf_hash,signature,state,schema_version')
    .eq(numberLookup ? 'receipt_number' : 'verification_token',token).in('state',['issued','revoked','superseded']).maybeSingle();
  if (error) return json({error:'VERIFICATION_UNAVAILABLE'},503);
  if (!row && numberLookup) {
    const { data, error } = await admin.from('payment_receipts').select('receipt_number,generation_state')
      .eq('receipt_number',token).maybeSingle();
    if (error) return json({error:'VERIFICATION_UNAVAILABLE'},503);
    if (!data) return json({state:'not_found'});
    const {data:job,error:jobError} = await admin.from('payment_receipts').select('id').eq('receipt_number',token).maybeSingle();
    if (jobError) return json({error:'VERIFICATION_UNAVAILABLE'},503);
    const {data:replacement,error:replacementError} = await admin.from('historical_receipt_jobs')
      .select('document_id').eq('original_receipt_id',job?.id || '').maybeSingle();
    if (replacementError) return json({error:'VERIFICATION_UNAVAILABLE'},503);
    if (replacement?.document_id) {
      const {data:doc,error:docError} = await admin.from('signed_receipt_documents').select('state').eq('id',replacement.document_id).maybeSingle();
      if (docError) return json({error:'VERIFICATION_UNAVAILABLE'},503);
      if (doc?.state === 'issued') return json({state:'superseded'});
    }
    return json({state:data.generation_state === 'ready' || data.generation_state === null ? 'legacy_unsigned' : 'not_found'});
  }
  if (!row) return json({state:'not_found'});
  const { data: key, error: keyError } = await admin.from('receipt_signing_keys').select('public_spki').eq('key_id',row.key_id).maybeSingle();
  if (keyError) return json({error:'VERIFICATION_UNAVAILABLE'},503);
  const valid = Boolean(key && row.schema_version === 1 && await verifyRecord(row,row.signature,key.public_spki));
  return json({state:valid ? row.state : 'invalid_signature', signature_valid:valid,
    receipt_number:row.receipt_number, issuer:issuerOn(row.signed_at), document_type:row.document_type,
    amount_paise:row.amount_paise,currency:row.currency,issued_at:row.signed_at,
    integrity:hash === null ? 'not_checked' : valid && hash === row.pdf_hash ? 'matched' : 'mismatch'});
}));
