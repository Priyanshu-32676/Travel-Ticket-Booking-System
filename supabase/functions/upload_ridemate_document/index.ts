import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
const PHOTO_ONLY = ['vehicle_photo', 'profile_photo'];
const FIELDS = ['doc_category', 'vehicle_id', 'side', 'doc_type', 'doc_number', 'expires_at', 'masked'] as const;

// The type is read from the file itself. The name and the type the browser reports are not trusted.
export function detectRideDocMime(bytes: Uint8Array, category: string): string | null {
  if (bytes.length < 4) return null;
  const at = (i: number, ...want: number[]) => want.every((b, k) => bytes[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (!PHOTO_ONLY.includes(category) && at(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  return null;
}

// A PDF that can run something or open other files is not a scan of a document.
export function isActivePdf(bytes: Uint8Array): boolean {
  return /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|OpenAction|AA)\b/.test(new TextDecoder('latin1').decode(bytes));
}

// Database errors look like "CODE: text for the member". Anything else is not shown.
export function plainError(message: string | undefined): string {
  const m = /^[A-Z_]+: (.+)$/.exec(message ?? '');
  return m ? m[1] : 'This document could not be saved. Please try again.';
}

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
