import { isSupabaseConfigured, supabase } from '../lib/supabase';

export async function refundCaseAction(action, data = {}) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Refund service is unavailable.');
  const { data: result, error } = await supabase.functions.invoke('manage_refund_case', { body: { action, data } });
  if (error || result?.error) {
    let code = result?.error;
    try { if (error?.context?.json) code = (await error.context.json()).error; } catch { /* Use fallback. */ }
    throw new Error((code || 'Refund request could not be completed').replace(/_/g, ' ').toLowerCase());
  }
  return result;
}

export async function uploadCaseProof(id, file) {
  const form = new FormData(); form.append('id', id); form.append('file', file);
  const { error } = await supabase.functions.invoke('manage_refund_case', { body: form });
  if (error) throw new Error('Proof upload failed. Check the file and refund status.');
}

export async function downloadRefundAcknowledgement(id) {
  const blob = await refundCaseAction('ack', { id });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = `refund-acknowledgement-${id}.pdf`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
