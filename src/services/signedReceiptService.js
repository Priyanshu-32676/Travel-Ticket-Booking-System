import { supabase } from '../lib/supabase';

export async function signedReceiptAction(action, id, extra = {}) {
  if (!supabase) throw new Error('Receipt service is unavailable.');
  const {data,error} = await supabase.functions.invoke('signed_receipt_actions',{body:{action,id,...extra}});
  if (error || data?.error) throw new Error('Receipt request could not be completed. Please try again.');
  return data;
}
