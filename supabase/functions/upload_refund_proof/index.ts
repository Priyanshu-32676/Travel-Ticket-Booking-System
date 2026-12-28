import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { detectImageMime } from '../_shared/validation.ts';
import { withCors } from '../_shared/cors.ts';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

Deno.serve(withCors(async (req) => {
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
  const refundId = String(form.get('refund_id') || '');
  const file = form.get('file') as File | null;
  if (!refundId || !file || file.size <= 0 || file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (!mime) return new Response(JSON.stringify({ error: 'INVALID_FILE_FORMAT' }), { status: 400 });

  // Pre-verify caller is a verified admin, assigned to the booking, and refund is in refund_processing
  const { data: roleRow } = await userClient.from('user_roles').select('role').eq('user_id', user.id).single();
  if (!roleRow || roleRow.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'FORBIDDEN_ROLE' }), { status: 403 });
  }
  const { data: refundRow, error: preErr } = await userClient
    .from('refunds')
    .select('id, booking_id, locked_at, completed_at, proof_path')
    .eq('id', refundId)
    .single();
  if (preErr || !refundRow || !refundRow.locked_at || refundRow.completed_at || refundRow.proof_path) {
    return new Response(JSON.stringify({ error: 'INVALID_REFUND_STATE_OR_UNAUTHORIZED' }), { status: 403 });
  }
  const { data: bookingRow } = await userClient
    .from('bookings')
    .select('assigned_admin_id, status')
    .eq('id', refundRow.booking_id)
    .single();
  if (!bookingRow || bookingRow.assigned_admin_id !== user.id || bookingRow.status !== 'refund_processing') {
    return new Response(JSON.stringify({ error: 'FORBIDDEN_ROLE' }), { status: 403 });
  }

  const ext = mime.split('/')[1];
  const objectPath = `${refundId}/${crypto.randomUUID()}.${ext}`;

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { error: uploadErr } = await adminClient.storage
    .from('refund-proofs')
    .upload(objectPath, bytes, { contentType: mime, upsert: false });

  if (uploadErr) return new Response(JSON.stringify({ error: 'STORAGE_UPLOAD_FAILED' }), { status: 500 });

  const { data, error: rpcErr } = await adminClient.rpc('finalize_refund_proof', {
    p_admin_id: user.id,
    p_refund_id: refundId,
    p_file_path: objectPath,
  });

  if (rpcErr) {
    const deterministic = ['P0001', '23505', '23503', '23514'].includes(rpcErr.code ?? '');
    if (deterministic) await adminClient.storage.from('refund-proofs').remove([objectPath]);
    return new Response(JSON.stringify({ error: rpcErr.message }), { status: deterministic ? 400 : 503 });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
