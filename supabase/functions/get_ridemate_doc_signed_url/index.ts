import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { isSealed, loadKeys, unseal } from '../_shared/seal.ts';

export const SIGNED_URL_EXPIRY_SECONDS = 60;
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user: who } } = await user.auth.getUser();
  if (!who) return json(401, { error: 'Unauthorized' });

  const body = await req.json().catch(() => ({}));
  if (typeof body?.document_id !== 'string' || !body.document_id) return json(400, { error: 'document_id required' });
  // The database lets only the owner and a designated reviewer through, and records every opening by a reviewer.
  const { data: doc, error } = await user.rpc('open_ride_document', { p_document_id: body.document_id });
  if (error || !doc) return json(404, { error: /deleted/.test(error?.message ?? '') ? 'This file was deleted because it is no longer needed.' : 'Document not found or forbidden' });

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
  const { data: signed } = await admin.storage.from('ridemate-docs').createSignedUrl(doc.file_path, SIGNED_URL_EXPIRY_SECONDS);
  if (!signed?.signedUrl) return json(500, { error: 'The file could not be opened. Please try again.' });
  const number = isSealed(doc.number) ? await loadKeys(admin).then((keys) => unseal(keys, doc.number, `licence:${doc.owner}`)).catch(() => null) : null;
  return json(200, { signed_url: signed.signedUrl, expires_in: SIGNED_URL_EXPIRY_SECONDS, ...(number ? { number } : {}) });
}));
