import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

function detectTicketMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 10 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    if (new TextDecoder().decode(bytes.slice(-64)).includes('%%EOF')) return 'application/pdf';
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
      bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9) return 'image/jpeg';
  if (bytes.length >= 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    if (new TextDecoder().decode(bytes.slice(-12)).includes('IEND')) return 'image/png';
  }
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });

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
  const ticketNumber = String(form.get('ticket_number') || '').trim();
  const rawCost = String(form.get('actual_ticket_cost') || '').trim();
  const file = form.get('file') as File | null;

  if (!bookingId || !file || file.size <= 0 || file.size > MAX_BYTES || !/^\d+(\.\d{1,2})?$/.test(rawCost)) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }
  const actualTicketCost = Number(rawCost);
  if (!Number.isFinite(actualTicketCost) || actualTicketCost < 0) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectTicketMime(bytes);
  if (!mime) return new Response(JSON.stringify({ error: 'INVALID_FILE_FORMAT' }), { status: 400 });

  const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1];
  const objectPath = `${bookingId}/${crypto.randomUUID()}.${ext}`;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { error: uploadErr } = await adminClient.storage
    .from('confirmed-tickets')
    .upload(objectPath, bytes, { contentType: mime, upsert: false });

  if (uploadErr) return new Response(JSON.stringify({ error: 'STORAGE_UPLOAD_FAILED' }), { status: 500 });

  const { data, error: rpcErr } = await adminClient.rpc('finalize_ticket_upload', {
    p_admin_id: user.id,
    p_booking_id: bookingId,
    p_ticket_number: ticketNumber,
    p_file_path: objectPath,
    p_file_name: safeName,
    p_actual_ticket_cost: actualTicketCost,
  });

  if (rpcErr) {
    const deterministic = ['P0001', '23505', '23503', '23514'].includes(rpcErr.code ?? '');
    if (deterministic) await adminClient.storage.from('confirmed-tickets').remove([objectPath]);
    return new Response(JSON.stringify({ error: rpcErr.message }), { status: deterministic ? 400 : 503 });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
