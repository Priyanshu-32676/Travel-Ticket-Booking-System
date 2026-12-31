// Evidence for a complaint. A form with a file adds it; { evidence_id } gives a reviewer a link that works for one minute.
// The database decides both and records every time a reviewer opens a file.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { MAX_DOC_BYTES, cleanImage, detectRideDocMime, isUnsafePdf, plainError } from '../_shared/rideFiles.ts';

const BUCKET = 'ridemate-evidence';
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const refusal = (message: string | undefined) => json(/^FORBIDDEN|^UNAUTHORIZED/.test(message ?? '') ? 403 : 400, { error: plainError(message) });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user: who } } = await user.auth.getUser();
  if (!who) return json(401, { error: 'Unauthorized' });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
  const bucket = admin.storage.from(BUCKET);

  if ((req.headers.get('Content-Type') ?? '').startsWith('application/json')) {
    const { evidence_id: id } = await req.json().catch(() => ({}));
    if (!UUID.test(String(id))) return json(400, { error: 'File not found' });
    const { data: path, error } = await user.rpc('open_ride_evidence', { p_evidence_id: id });
    if (error) return refusal(error.message);
    const { data: link, error: failed } = await bucket.createSignedUrl(path, 60);
    return failed ? json(500, { error: 'The file could not be opened. Please try again.' }) : json(200, { signed_url: link.signedUrl });
  }

  const form = await req.formData().catch(() => null);
  const report = String(form?.get('report_id') ?? '');
  const file = form?.get('file');
  if (!UUID.test(report)) return json(400, { error: 'Complaint not found' });
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX_DOC_BYTES) return json(400, { error: 'File must be between 1 byte and 5 MB' });
  const { error: refused } = await user.rpc('check_ride_evidence', { p_report_id: report });
  if (refused) return refusal(refused.message);

  const sent = new Uint8Array(await file.arrayBuffer());
  const mime = detectRideDocMime(sent, 'evidence');
  if (!mime) return json(400, { error: 'Send a JPG, PNG, WEBP or PDF file.' });
  if (mime === 'application/pdf' && await isUnsafePdf(sent)) return json(400, { error: 'This PDF has a password or active content. Send a photo or a plain scan instead.' });
  const bytes = cleanImage(sent, mime);
  if (!bytes) return json(400, { error: 'This picture is damaged. Take it again or choose another one.' });
  const path = `${report}/${crypto.randomUUID()}.${mime.split('/')[1].replace('jpeg', 'jpg')}`;
  const { error: notStored } = await bucket.upload(path, bytes, { contentType: mime, upsert: false });
  if (notStored) return json(500, { error: 'The file could not be stored. Please try again.' });
  const { data, error } = await admin.rpc('save_ride_evidence', { p_user: who.id, p_report_id: report, p_path: path, p_mime: mime, p_size: bytes.length });
  if (error) { await bucket.remove([path]).catch(() => {}); return refusal(error.message); }
  return json(201, data);
}));
