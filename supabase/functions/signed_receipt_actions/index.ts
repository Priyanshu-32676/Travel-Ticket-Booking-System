import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { withCors } from '../_shared/cors.ts';
import { requireStaff } from '../_shared/staff.ts';
import { json } from '../_shared/razorpay.ts';
import { BRAND } from '../_shared/brand.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(withCors(async req => {
  if (req.method !== 'POST') return json({error:'METHOD_NOT_ALLOWED'},405);
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return json({error:'AUTH_REQUIRED'},401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const {data:auth,error:authError} = await admin.auth.getUser(token);
  if (authError || !auth.user?.email_confirmed_at) return json({error:'AUTH_REQUIRED'},401);
  const {data:role,error:roleError} = await admin.from('user_roles').select('role').eq('user_id',auth.user.id).maybeSingle();
  if (roleError || !['admin','customer'].includes(role?.role || '')) return json({error:'FORBIDDEN'},403);
  if (role?.role === 'admin') { const staff = await requireStaff(req); if ('refused' in staff) return staff.refused!; }
  let body;
  try { body = await req.json(); } catch { return json({error:'INVALID_INPUT'},400); }
  const action = String(body.action || ''), id = String(body.id || '');
  if (!uuid.test(id) || !['metadata','refund_metadata','download','retry','revoke','reissue','legacy_reissue'].includes(action))
    return json({error:'INVALID_INPUT'},400);
  if (['retry','revoke','reissue','legacy_reissue'].includes(action)) {
    if (role?.role !== 'admin') return json({error:'FORBIDDEN'},403);
    const reason = String(body.reason || '').trim();
    if (!reason || reason.length > 500) return json({error:'REASON_REQUIRED'},400);
    const {data,error} = action === 'legacy_reissue'
      ? await admin.rpc('request_legacy_receipt_reissue',{p_actor:auth.user.id,p_receipt:id,p_reason:reason})
      : await admin.rpc('manage_signed_document',{p_actor:auth.user.id,p_action:action,p_id:id,p_reason:reason});
    if (error) return json({error:'ACTION_REJECTED'},400);
    return json(data);
  }
  let docs;
  if (action === 'metadata' || action === 'refund_metadata') {
    if (action === 'metadata') {
      const {data:receipt,error} = await admin.from('payment_receipts').select('payment_id').eq('id',id).maybeSingle();
      if (error || !receipt) return json({error:'NOT_FOUND'},404);
      const {data:payment} = await admin.from('payments').select('customer_id').eq('id',receipt.payment_id).maybeSingle();
      if (!payment || (role?.role !== 'admin' && payment.customer_id !== auth.user.id)) return json({error:'FORBIDDEN'},403);
    } else {
      const {data:refund,error} = await admin.from('refund_cases').select('customer_id').eq('id',id).maybeSingle();
      if (error || !refund) return json({error:'NOT_FOUND'},404);
      if (role?.role !== 'admin' && refund.customer_id !== auth.user.id) return json({error:'FORBIDDEN'},403);
    }
    const result = await admin.from('signed_receipt_documents').select('id,receipt_number,state,verification_token,created_at,previous_id,legacy_reissue')
      .eq(action === 'metadata' ? 'payment_receipt_id' : 'refund_case_id',id).order('created_at',{ascending:false});
    if (result.error) return json({error:'UNAVAILABLE'},503);
    docs = result.data || [];
    if (role?.role === 'admin' && docs.length) {
      const {data:events,error} = await admin.from('receipt_document_events').select('document_id,action,reason,created_at')
        .in('document_id',docs.map(d => d.id)).order('created_at',{ascending:false});
      if (error) return json({error:'UNAVAILABLE'},503);
      return json({documents:docs,events});
    }
    return json({documents:docs});
  }
  const {data:doc,error} = await admin.from('signed_receipt_documents')
    .select('customer_id,state,file_path,receipt_number,document_type').eq('id',id).maybeSingle();
  if (error || !doc) return json({error:'NOT_FOUND'},404);
  if (role?.role !== 'admin' && doc.customer_id !== auth.user.id) return json({error:'FORBIDDEN'},403);
  if (!doc.file_path || !['issued','revoked','superseded'].includes(doc.state)) return json({error:'NOT_READY'},409);
  if (role?.role !== 'admin' && doc.state !== 'issued') return json({error:'DOCUMENT_INACTIVE'},403);
  const filename = `${BRAND}-` + (doc.document_type === 'refund' ? 'Refund-' : 'Receipt-') + doc.receipt_number + '.pdf';
  const {data:url,error:signError} = await admin.storage.from('payment-receipts').createSignedUrl(doc.file_path,60,
    body.download === true ? {download:filename} : undefined);
  if (signError || !url) return json({error:'UNAVAILABLE'},503);
  return json({url:url.signedUrl});
}));
