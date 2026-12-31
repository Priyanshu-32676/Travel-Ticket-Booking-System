import { detectImageMime } from '../_shared/validation.ts';
import { withCors } from '../_shared/cors.ts';
import { requireStaff, refusedForGood, safeError } from '../_shared/staff.ts';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  const staff = await requireStaff(req);
  if ('refused' in staff) return staff.refused!;
  const { user, admin: adminClient } = staff;

  const form = await req.formData().catch(() => null);
  if (!form) return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  const assetType = String(form.get('asset_type') || '');
  const file = form.get('file') as File | null;
  if (assetType !== 'logo' || !file || file.size <= 0 || file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (!mime) return new Response(JSON.stringify({ error: 'INVALID_FILE_FORMAT' }), { status: 400 });

  const ext = mime.split('/')[1];
  const objectPath = `${assetType}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadErr } = await adminClient.storage
    .from('agency-assets')
    .upload(objectPath, bytes, { contentType: mime, upsert: false });

  if (uploadErr) return new Response(JSON.stringify({ error: 'STORAGE_UPLOAD_FAILED' }), { status: 500 });

  const { data, error: rpcErr } = await adminClient.rpc('finalize_agency_asset', {
    p_admin_id: user.id,
    p_asset_type: assetType,
    p_file_path: objectPath,
  });

  if (rpcErr) {
    const deterministic = refusedForGood(rpcErr.code);
    if (deterministic) await adminClient.storage.from('agency-assets').remove([objectPath]);
    return new Response(JSON.stringify({ error: safeError(rpcErr.message) }), { status: deterministic ? 400 : 503 });
  }

  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
