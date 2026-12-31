import { detectImageMime } from '../_shared/validation.ts';
import { withCors } from '../_shared/cors.ts';
import { requireStaff, refusedForGood, safeError } from '../_shared/staff.ts';

const MAX_BYTES = { logo: 5 * 1024 * 1024, campaign: 1024 * 1024 }; // pictures of campaigns are shown on the home page

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  const staff = await requireStaff(req);
  if ('refused' in staff) return staff.refused!;
  const { user, admin: adminClient } = staff;

  const form = await req.formData().catch(() => null);
  if (!form) return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  const assetType = String(form.get('asset_type') || '') as keyof typeof MAX_BYTES;
  const file = form.get('file') as File | null;
  if (!Object.hasOwn(MAX_BYTES, assetType) || !file || file.size <= 0 || file.size > MAX_BYTES[assetType]) {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (!mime) return new Response(JSON.stringify({ error: 'INVALID_FILE_FORMAT' }), { status: 400 });

  const ext = mime.split('/')[1];
  const objectPath = `${assetType}/${crypto.randomUUID()}.${ext}`;

  // A picture for a campaign only gets a place here. save_campaign connects it, and only a Super Admin may do that.
  if (assetType === 'campaign') {
    const { data: isSuper } = await adminClient.from('ride_reviewers').select('user_id').eq('user_id', user.id).eq('is_super_admin', true).maybeSingle();
    if (!isSuper) return new Response(JSON.stringify({ error: 'Only a Super Admin can do this' }), { status: 403 });
    const { error } = await adminClient.storage.from('campaign-images').upload(objectPath, bytes, { contentType: mime, upsert: false });
    return new Response(JSON.stringify(error ? { error: 'STORAGE_UPLOAD_FAILED' } : { path: objectPath }), { status: error ? 500 : 200, headers: { 'Content-Type': 'application/json' } });
  }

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
