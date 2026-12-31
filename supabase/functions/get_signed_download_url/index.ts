import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { BRAND } from '../_shared/brand.ts';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user || !user.email_confirmed_at) {
    return new Response(JSON.stringify({ error: 'AUTH_REQUIRED' }), { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  const { receipt_id, ticket_id, quotation_id, refund_id, agency_asset } = body;

  let bucket = '';
  let filePath = '';
  let downloadName = 'payment-receipt.pdf';

  if (receipt_id) {
    const { data, error } = await userClient.from('payment_receipts').select('file_path,generation_state,receipt_number').eq('id', receipt_id).single();
    if (error || !data) return new Response(JSON.stringify({ error: 'UNAUTHORIZED_OR_NOT_FOUND' }), { status: 403 });
    bucket = 'payment-receipts';
    filePath = data.file_path;
    if (data.receipt_number) downloadName = `${BRAND}-Receipt-` + data.receipt_number + '.pdf';
    {
      const service = createClient(supabaseUrl, serviceKey);
      const {data:doc,error:docError} = await service.from('signed_receipt_documents')
        .select('file_path,receipt_number').eq('payment_receipt_id',receipt_id).eq('state','issued').maybeSingle();
      if (docError) return new Response(JSON.stringify({error:'DOCUMENT_LOOKUP_FAILED'}),{status:503});
      if (doc?.file_path) {
        filePath = doc.file_path;
        downloadName = `${BRAND}-Receipt-` + doc.receipt_number + '.pdf';
      } else if (!filePath || filePath.startsWith('signed/') || (data.generation_state && data.generation_state !== 'ready')) {
        return new Response(JSON.stringify({error:'DOCUMENT_INACTIVE'}),{status:403});
      }
    }
  } else if (ticket_id) {
    const { data, error } = await userClient.from('tickets').select('file_path').eq('id', ticket_id).single();
    if (error || !data) return new Response(JSON.stringify({ error: 'UNAUTHORIZED_OR_NOT_FOUND' }), { status: 403 });
    bucket = 'confirmed-tickets';
    filePath = data.file_path;
  } else if (quotation_id) {
    const { data, error } = await userClient.from('quotations').select('collector_qr_path').eq('id', quotation_id).single();
    if (error || !data || !data.collector_qr_path) {
      return new Response(JSON.stringify({ error: 'UNAUTHORIZED_OR_NOT_FOUND' }), { status: 403 });
    }
    bucket = 'agency-assets';
    filePath = data.collector_qr_path;
  } else if (refund_id) {
    const { data, error } = await userClient
      .from('refunds')
      .select('proof_path, completed_at, customer_id')
      .eq('id', refund_id)
      .single();
    if (error || !data || !data.proof_path) {
      return new Response(JSON.stringify({ error: 'UNAUTHORIZED_OR_NOT_FOUND' }), { status: 403 });
    }
    if (!data.completed_at && data.customer_id === user.id) {
      return new Response(JSON.stringify({ error: 'REFUND_NOT_COMPLETED' }), { status: 403 });
    }
    bucket = 'refund-proofs';
    filePath = data.proof_path;
  } else if (agency_asset === 'logo' || agency_asset === 'payment_qr') {
    const col = agency_asset === 'logo' ? 'logo_path' : 'payment_qr_path';
    const { data, error } = await userClient.from('agency_settings').select(col).limit(1).single();
    const pathVal = data ? (data as Record<string, string | null>)[col] : null;
    if (error || !pathVal) return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    bucket = 'agency-assets';
    filePath = pathVal;
  } else {
    return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, serviceKey);
  const { data: signed, error: signErr } = await adminClient.storage
    .from(bucket)
    .createSignedUrl(filePath, 60, receipt_id && body.download === true ? { download: downloadName } : undefined);

  if (signErr || !signed) {
    return new Response(JSON.stringify({ error: 'SIGNED_URL_FAILED' }), { status: 500 });
  }

  return new Response(JSON.stringify({ signedUrl: signed.signedUrl, expiresIn: 60 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}));
