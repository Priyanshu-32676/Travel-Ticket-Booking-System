import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { MAX_DOC_BYTES, PHOTO_ONLY, detectRideDocMime, isActivePdf, plainError } from '../_shared/rideFiles.ts';

export { MAX_DOC_BYTES, detectRideDocMime, isActivePdf, plainError };

const FIELDS = ['doc_category', 'vehicle_id', 'side', 'doc_type', 'doc_number', 'expires_at', 'masked'] as const;

export function readDetails(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of FIELDS) { const v = form.get(key); if (typeof v === 'string' && v.trim()) out[key] = v.trim(); }
  const classes = form.get('licence_classes');
  if (typeof classes === 'string' && classes) out.licence_classes = classes.split(',').map((c) => c.trim()).filter(Boolean);
  return out;
}

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user: who } } = await user.auth.getUser();
  if (!who) return json(401, { error: 'Unauthorized' });

  const form = await req.formData().catch(() => null);
  if (!form) return json(400, { error: 'The upload did not arrive completely. Please try again.' });
  const details = readDetails(form);
  const file = form.get('file');
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX_DOC_BYTES) return json(400, { error: 'File must be between 1 byte and 5 MB' });

  // The database decides who may send what, before anything is stored.
  const { error: refused } = await user.rpc('check_ride_upload', { p_details: details });
  if (refused) return json(refused.message.startsWith('UPLOAD_PAUSED') ? 503 : /^FORBIDDEN|^UNAUTHORIZED/.test(refused.message) ? 403 : 400, { error: plainError(refused.message) });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectRideDocMime(bytes, String(details.doc_category));
  if (!mime) return json(400, { error: PHOTO_ONLY.includes(String(details.doc_category)) ? 'Send a photo as JPG, PNG or WEBP.' : 'Send a JPG, PNG, WEBP or PDF file.' });
  if (mime === 'application/pdf' && isActivePdf(bytes)) return json(400, { error: 'This PDF contains active content. Send a photo or a plain scan instead.' });

  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
  const path = `${who.id}/${details.doc_category}/${crypto.randomUUID()}.${mime.split('/')[1].replace('jpeg', 'jpg')}`;
  const bucket = admin.storage.from('ridemate-docs');
  const { error: notStored } = await bucket.upload(path, bytes, { contentType: mime, upsert: false });
  if (notStored) return json(500, { error: 'The file could not be stored. Please try again.' });

  const { data, error } = await admin.rpc('save_ride_upload', { p_owner: who.id, p_details: details, p_path: path, p_name: file.name, p_mime: mime, p_size: file.size, p_hash: hash });
  if (error) {
    await bucket.remove([path]).catch(() => {});
    return json(400, { error: plainError(error.message) });
  }
  return json(201, data);
}));
