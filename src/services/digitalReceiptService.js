import { supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export async function getReceiptUrl(receiptId, download = false) {
  if (!supabase || !receiptId) return { error: 'Receipt is not available yet.' };
  const { data, error } = await supabase.functions.invoke('get_signed_download_url', {
    body: { receipt_id: receiptId, download },
  });
  return error || !data?.signedUrl
    ? { error: toFriendlyError(error, 'Unable to open the receipt right now.') }
    : { url: data.signedUrl };
}
