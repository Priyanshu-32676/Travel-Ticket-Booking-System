import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';

export const SIGNED_URL_EXPIRY_SECONDS = 60;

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

  const body = await req.json().catch(() => ({}));
  const documentId = typeof body?.document_id === 'string' ? body.document_id : '';
  if (!documentId) {
    return new Response(JSON.stringify({ error: 'document_id required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  // RLS on userClient ensures only owner or verified admin can read the document row
  const { data: doc, error: docErr } = await userClient
    .from('ride_documents')
    .select('id, file_path')
    .eq('id', documentId)
    .maybeSingle();

  if (docErr || !doc) {
    return new Response(JSON.stringify({ error: 'Document not found or forbidden' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: signed, error: signErr } = await adminClient.storage
    .from('ridemate-docs')
    .createSignedUrl(doc.file_path, SIGNED_URL_EXPIRY_SECONDS);

  if (signErr || !signed?.signedUrl) {
    return new Response(JSON.stringify({ error: 'Failed to generate signed URL' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify({ signed_url: signed.signedUrl, expires_in: SIGNED_URL_EXPIRY_SECONDS }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
