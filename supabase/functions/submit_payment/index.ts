import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { withCors } from '../_shared/cors.ts';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

function detectMimeAndValidateStructure(bytes: Uint8Array): string | null {
  // JPEG: SOI (FF D8 FF) and EOI (FF D9)
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    if (bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9) return 'image/jpeg';
    return null;
  }
  // PNG: signature + IEND chunk
  if (bytes.length >= 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const tail = new TextDecoder().decode(bytes.slice(-12));
    if (tail.includes('IEND')) return 'image/png';
    return null;
  }
  // PDF: %PDF- header and %%EOF trailer
  if (bytes.length >= 10 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    const tail = new TextDecoder().decode(bytes.slice(-64));
    if (tail.includes('%%EOF')) return 'application/pdf';
    return null;
  }
  // WEBP: RIFF....WEBP and valid RIFF chunk size
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    const riffSize = bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24);
    if (riffSize + 8 <= bytes.length) return 'image/webp';
    return null;
  }
  return null;
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user || !user.email_confirmed_at) {
    return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
  }

  const form = await req.formData();
  const bookingId = String(form.get('booking_id') || '');
  const quotationId = String(form.get('quotation_id') || '');
  const amount = Number(form.get('amount'));
  const currency = String(form.get('currency') || '');
  const utrNumber = String(form.get('utr_number') || '').trim();
  const file = form.get('file') as File | null;

  if (!bookingId || !quotationId || !utrNumber || !file || file.size <= 0 || file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectMimeAndValidateStructure(bytes);
  if (!mime) {
    return new Response(JSON.stringify({ error: 'INVALID_FILE_FORMAT' }), { status: 400 });
  }

  const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1];
  const objectPath = `${user.id}/${bookingId}/${crypto.randomUUID()}.${ext}`;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { error: uploadErr } = await adminClient.storage
    .from('payment-receipts')
    .upload(objectPath, bytes, { contentType: mime, upsert: false });

  if (uploadErr) {
    return new Response(JSON.stringify({ error: 'STORAGE_UPLOAD_FAILED' }), { status: 500 });
  }

  const { data, error: rpcErr } = await adminClient.rpc('finalize_payment_submission', {
    p_customer_id: user.id,
    p_booking_id: bookingId,
    p_quotation_id: quotationId,
    p_amount: amount,
    p_currency: currency,
    p_utr_number: utrNumber,
    p_file_path: objectPath,
    p_file_name: safeName,
    p_mime_type: mime,
    p_file_size: bytes.byteLength,
  });

  if (rpcErr) {
    // Only delete on explicit deterministic DB rollback (e.g. P0001/23505/23503); preserve on ambiguous/timeout errors
    const deterministicRollback = ['P0001', '23505', '23503', '23514'].includes(rpcErr.code ?? '');
    if (deterministicRollback) {
      await adminClient.storage.from('payment-receipts').remove([objectPath]);
    }
    return new Response(JSON.stringify({ error: rpcErr.message }), { status: deterministicRollback ? 400 : 503 });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
