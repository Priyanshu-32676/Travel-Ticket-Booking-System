import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { requireStaff } from '../_shared/staff.ts';
import { json, razorpay } from '../_shared/razorpay.ts';
import { detectImageMime } from '../_shared/validation.ts';

const externalEnabled = () => Deno.env.get('REFUND_EXTERNAL_ENABLED') === 'true';
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function destinationKey() {
  const bytes = decode(Deno.env.get('REFUND_DESTINATION_ENCRYPTION_KEY') || '');
  if (bytes.length !== 32) throw new Error('DESTINATION_CONFIGURATION_REQUIRED');
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await destinationKey(), new TextEncoder().encode(value)));
  return encode(iv) + '.' + encode(encrypted);
}
async function unseal(value: string) {
  const [iv, ciphertext] = value.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, await destinationKey(), decode(ciphertext)));
}

// Fetch only. Refund initiation and transfers are deliberately outside this function.
async function paymentEvidence(paymentId: string) {
  const payment = await razorpay('payments/' + paymentId);
  if (payment.id !== paymentId || !/^order_[A-Za-z0-9]+$/.test(payment.order_id || '')) throw new Error('PAYMENT_MISMATCH');
  let pending = false, refunded = 0;
  for (let skip = 0; ; skip += 100) {
    const page = await razorpay(`payments/${paymentId}/refunds?count=100&skip=${skip}`);
    if (!Array.isArray(page.items) || skip >= 10000) throw new Error('RECONCILIATION_REQUIRED');
    for (const refund of page.items) {
      if (refund.payment_id !== paymentId || !Number.isSafeInteger(refund.amount)) throw new Error('REFUND_MISMATCH');
      if (refund.status === 'pending') pending = true;
      else if (refund.status === 'processed') refunded += refund.amount;
      else if (refund.status !== 'failed') throw new Error('RECONCILIATION_REQUIRED');
    }
    if (page.items.length < 100) break;
  }
  return { payment_id: payment.id, captured: payment.captured === true && ['captured','refunded'].includes(payment.status),
    pending_refund: pending, refunded_paise: refunded };
}

Deno.serve(withCors(async req => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return json({ error: 'AUTH_REQUIRED' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user?.email_confirmed_at) return json({ error: 'AUTH_REQUIRED' }, 401);
  const actor = auth.user.id;
  const { data: role } = await admin.from('user_roles').select('role').eq('user_id', actor).maybeSingle();
  if (!role || !['admin','customer'].includes(role.role)) return json({ error: 'FORBIDDEN_ROLE' }, 403);
  if (role.role === 'admin') { const staff = await requireStaff(req); if ('refused' in staff) return staff.refused!; }
  async function manage(action: string, data: Record<string, unknown>, evidence: Record<string, unknown> = {}) {
    const { data: result, error } = await admin.rpc('manage_refund_case', { p_actor: actor, p_action: action, p_data: data, p_evidence: evidence });
    if (error) throw new Error(/^[A-Z_]+$/.test(error.message) ? error.message : 'REFUND_REQUEST_REJECTED');
    return result;
  }
  try {
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      if (role.role !== 'admin') return json({ error: 'FORBIDDEN_ROLE' }, 403);
      const form = await req.formData(), id = String(form.get('id') || ''), file = form.get('file');
      if (!/^[0-9a-f-]{36}$/i.test(id) || !(file instanceof File) || file.size < 1 || file.size > 5242880) return json({ error: 'INVALID_PROOF' }, 400);
      const { data: current } = await admin.from('refund_cases').select('status,method,proof_path').eq('id', id).maybeSingle();
      if (!current || current.status !== 'PROCESSING' || current.method !== 'external' || current.proof_path) return json({ error: 'INVALID_PROOF' }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer()), mime = detectImageMime(bytes);
      if (!mime || !['image/jpeg','image/png','image/webp'].includes(mime)) return json({ error: 'INVALID_PROOF' }, 400);
      const path = `${id}/${crypto.randomUUID()}.${mime.split('/')[1]}`;
      const { error: uploadError } = await admin.storage.from('refund-proofs').upload(path, bytes, { contentType: mime, upsert: false });
      if (uploadError) throw new Error('PROOF_UPLOAD_FAILED');
      try { return json(await manage('proof', { id, path })); }
      catch (error) { throw error; } // Preserve uploads if the RPC outcome is uncertain.
    }
    const body = await req.json(), action = String(body.action || ''), data = { ...(body.data || {}) };
    if (!['list','count','request','admin_request','legacy_destination','review','investigate','reconcile','approve','reject','process','record_gateway','external_complete',
      'authorize_external','submit_destination','verify_destination','reveal_destination','ack','proof_url'].includes(action)) return json({ error: 'INVALID_ACTION' }, 400);
    if (role.role === 'admin' && ['approve','process','record_gateway','external_complete','authorize_external','reveal_destination','legacy_destination'].includes(action)) { const staff = await requireStaff(req, { recent: true }); if ('refused' in staff) return staff.refused!; }
    if (role.role === 'customer' && !['list','request','submit_destination','ack'].includes(action)) return json({ error: 'FORBIDDEN_ROLE' }, 403);
    if (['authorize_external','submit_destination','verify_destination','reveal_destination','legacy_destination','external_complete'].includes(action) && !externalEnabled()) return json({ error: 'EXTERNAL_REFUNDS_DISABLED' }, 403);
    if (action === 'legacy_destination') {
      const { data: upi, error } = await admin.rpc('reveal_legacy_refund_destination', { p_actor: actor, p_booking: data.booking_id });
      if (error) return json({ error: 'FORBIDDEN_ROLE' }, 403);
      return new Response(JSON.stringify({ upi }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }
    if (action === 'process' && data.method === 'external' && !externalEnabled()) return json({ error: 'EXTERNAL_REFUNDS_DISABLED' }, 403);
    if (action === 'process' && data.method === 'external' && externalEnabled()) data.external_permitted = true;
    if (action === 'list') return json({ rows: await manage(action, data), external_enabled: externalEnabled() });
    if (action === 'authorize_external') data.permitted = true; // Explicit administrator review in the UI.
    if (action === 'submit_destination') {
      const upi = String(data.upi || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,128}@[a-z0-9]{2,64}$/.test(upi)) return json({ error: 'INVALID_UPI' }, 400);
      data.ciphertext = await seal(upi); data.mask = upi[0] + '***@' + upi.split('@')[1]; delete data.upi;
    }
    if (action === 'proof_url') {
      const { data: row } = await admin.from('refund_cases').select('proof_path').eq('id', data.id).maybeSingle();
      if (!row?.proof_path) return json({ error: 'PROOF_UNAVAILABLE' }, 404);
      const { data: signed, error } = await admin.storage.from('refund-proofs').createSignedUrl(row.proof_path, 60);
      if (error) throw new Error('PROOF_UNAVAILABLE');
      return json({ url: signed.signedUrl });
    }
    if (action === 'ack') {
      const row = await manage('ack', data);
      const { data: doc, error: docError } = await admin.from('signed_receipt_documents')
        .select('file_path').eq('refund_case_id',row.id).eq('state','issued').maybeSingle();
      if (docError || !doc?.file_path) return json({error:'ACKNOWLEDGEMENT_BEING_PREPARED'},409);
      const {data:pdf,error:downloadError} = await admin.storage.from('payment-receipts').download(doc.file_path);
      if (downloadError || !pdf) return json({error:'ACKNOWLEDGEMENT_UNAVAILABLE'},503);
      return new Response(pdf, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }
    if (action === 'reveal_destination') {
      const result = await manage(action, data);
      return new Response(JSON.stringify({ upi: await unseal(result.ciphertext) }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
      });
    }
    let evidence: Record<string, unknown> = {};
    if (['reconcile','approve','process','record_gateway','external_complete'].includes(action)) {
      const { data: row, error } = await admin.from('refund_cases').select('booking_id,payment_id,gateway_refund_id').eq('id', data.id).maybeSingle();
      if (error || !row) return json({ error: 'NOT_FOUND' }, 404);
      let query = admin.from('payments').select('utr_number,gateway_provider');
      const { data: payment } = row.payment_id ? await query.eq('id', row.payment_id).maybeSingle()
        : await query.eq('booking_id', row.booking_id).eq('status','verified').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (payment?.gateway_provider === 'razorpay') evidence = await paymentEvidence(payment.utr_number);
      if (action === 'approve' && row.gateway_refund_id) {
        const previous = await razorpay('refunds/' + row.gateway_refund_id);
        evidence.previous_refund_failed = previous.id === row.gateway_refund_id && previous.payment_id === payment?.utr_number && previous.status === 'failed';
      }
      if (action === 'record_gateway') {
        const id = String(data.refund_id || row.gateway_refund_id || '');
        if (!/^rfnd_[A-Za-z0-9]+$/.test(id)) return json({ error: 'INVALID_REFUND_ID' }, 400);
        const refund = await razorpay('refunds/' + id);
        if (refund.id !== id || refund.currency !== 'INR') return json({ error: 'REFUND_MISMATCH' }, 400);
        evidence = { ...evidence, refund_id: id, refund_payment_id: refund.payment_id, refund_amount: refund.amount, refund_status: refund.status };
      }
    }
    return json(await manage(action, data, evidence));
  } catch (error) {
    const message = error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'REFUND_SERVICE_UNAVAILABLE';
    return json({ error: message }, 400);
  }
}));
