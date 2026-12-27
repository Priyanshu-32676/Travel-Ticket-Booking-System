import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return 'Service configuration is not ready yet. Please try again later.';
  }
  return null;
}

export async function acceptQuotation(quotationId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('accept_quotation', {
      p_quotation_id: quotationId,
    });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function rejectQuotation(quotationId, remarks = '') {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('reject_quotation', {
      p_quotation_id: quotationId,
      p_remarks: remarks ? remarks.trim() : null,
    });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function submitPayment({
  bookingId,
  quotationId,
  amount,
  currency = 'INR',
  utrNumber,
  file,
}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const formData = new FormData();
    formData.append('booking_id', bookingId);
    formData.append('quotation_id', quotationId);
    formData.append('amount', String(amount));
    formData.append('currency', currency);
    formData.append('utr_number', utrNumber.trim());
    formData.append('file', file);

    const { data, error } = await supabase.functions.invoke('submit_payment', {
      body: formData,
    });
    if (error) {
      return { data: null, error: toFriendlyError(error) };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getSignedDownloadUrl(bucket, path) {
  const notReady = assertSupabaseReady();
  if (notReady) return { url: null, error: notReady };

  try {
    const { data, error } = await supabase.functions.invoke(
      'get_signed_download_url',
      {
        body: { bucket, path },
      }
    );
    if (error || !data?.signedUrl) {
      return {
        url: null,
        error: toFriendlyError(error, 'Unable to prepare download link.'),
      };
    }
    return { url: data.signedUrl, error: null };
  } catch (err) {
    return { url: null, error: toFriendlyError(err) };
  }
}
