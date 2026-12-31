import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const ALLOWED_CATEGORIES = [
  'identity_age',
  'college_id',
  'driving_licence',
  'rc',
  'insurance',
  'pollution',
  'vehicle_photo',
] as const;

export function detectRideDocMime(bytes: Uint8Array, category: string): string | null {
  if (bytes.length < 4) return null;
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  // WEBP
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  // PDF (not allowed for vehicle_photo)
  if (category !== 'vehicle_photo' && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  return null;
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: reviewers } = await admin.from("ride_reviewers").select("user_id").eq("is_active", true).is("revoked_at", null).limit(1);
  if (!reviewers?.length) return Response.json({ error: "Document review is paused" }, { status: 503 });
  // A rejected member must be able to send a corrected document; a suspended one must not.
  const { data: member } = await userClient.from('ride_members').select('user_id')
    .eq('user_id', user.id).in('membership_status', ['active', 'pending', 'rejected']).maybeSingle();
  if (!member) return Response.json({ error: 'Membership required' }, { status: 403 });

  const form = await req.formData();
  const category = String(form.get('doc_category') ?? '');
  const vehicleId = form.get('vehicle_id') ? String(form.get('vehicle_id')) : null;
  const expiresAt = form.get('expires_at') ? String(form.get('expires_at')) : null;
  const file = form.get('file');

  if (!ALLOWED_CATEGORIES.includes(category as typeof ALLOWED_CATEGORIES[number])) {
    return new Response(JSON.stringify({ error: 'Invalid document category' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX_DOC_BYTES) {
    return new Response(JSON.stringify({ error: 'File must be between 1 byte and 5 MB' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  if (vehicleId) {
    const { data: vehicle } = await userClient.from('ride_vehicles').select('id')
      .eq('id', vehicleId).eq('owner_id', user.id).eq('is_active', true).maybeSingle();
    if (!vehicle) return Response.json({ error: 'Vehicle unavailable' }, { status: 403 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectRideDocMime(bytes, category);
  if (!mime) {
    return new Response(JSON.stringify({ error: 'Unsupported or malformed file format' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1].replace('jpeg', 'jpg');
  const storagePath = `${user.id}/${category}/${crypto.randomUUID()}.${ext}`;

  const { error: upErr } = await adminClient.storage.from('ridemate-docs').upload(storagePath, bytes, { contentType: mime, upsert: false });
  if (upErr) {
    return new Response(JSON.stringify({ error: upErr.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  const { data: docRow, error: insErr } = await adminClient
    .from('ride_documents')
    .insert({
      owner_id: user.id,
      vehicle_id: vehicleId,
      doc_category: category,
      file_path: storagePath,
      file_name: file.name.slice(0, 120),
      mime_type: mime,
      file_size: file.size,
      expires_at: expiresAt,
    })
    .select('id, status')
    .single();

  if (insErr) {
    await adminClient.storage.from('ridemate-docs').remove([storagePath]).catch(() => {});
    return new Response(JSON.stringify({ error: insErr.message }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify({ document_id: docRow.id, status: docRow.status }), { status: 201, headers: { 'Content-Type': 'application/json' } });
}));
