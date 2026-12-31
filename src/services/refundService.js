import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return 'Service configuration is not ready yet. Please try again later.';
  }
  return null;
}

export function mapRefundRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingId: row.booking_id,
    paymentId: row.payment_id,
    customerId: row.customer_id,
    initiatedBy: row.initiated_by,
    reason: row.reason || '',
    amountDue: Number(row.amount_due || 0),
    currency: row.currency || 'INR',
    refundUpiId: row.refund_upi_id || '',
    refundAmount:
      row.refund_amount !== null && row.refund_amount !== undefined
        ? Number(row.refund_amount)
        : null,
    refundUtr: row.refund_utr || '',
    refundDate: row.refund_date || '',
    proofPath: row.proof_path || '',
    lockedAt: row.locked_at || '',
    completedBy: row.completed_by || '',
    completedAt: row.completed_at || '',
    createdAt: row.created_at || '',
    targetAt: row.target_at || '',
  };
}

export async function initiateRefund(bookingId, reason) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('initiate_refund', {
      p_booking_id: bookingId,
      p_reason: (reason || '').trim(),
    });
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data: mapRefundRow(data), error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function submitRefundUpi(bookingId, upiId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const cleanUpi = upiId ? upiId.trim() : '';
    if (cleanUpi) return { data: null, error: 'Provide an alternative destination through Refund history after authorization.' };
    const { data, error } = await supabase.rpc('clear_legacy_refund_destination', { p_booking: bookingId });
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data: mapRefundRow(data), error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function lockRefundDestination(bookingId, expectedUpi) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const cleanUpi = expectedUpi ? expectedUpi.trim() : '';
    const { data, error } = await supabase.rpc('lock_legacy_refund', {
      p_booking: bookingId,
      p_mask: cleanUpi || null,
    });
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data: mapRefundRow(data), error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function uploadRefundProof(refundId, file) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const formData = new FormData();
    formData.append('refund_id', refundId);
    formData.append('file', file);

    const { data, error } = await supabase.functions.invoke(
      'upload_refund_proof',
      { body: formData }
    );
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function completeRefund({
  bookingId,
  amount,
  utr,
  refundDate,
  attachProof = false,
}) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase.rpc('complete_legacy_refund', {
      p_booking: bookingId,
      p_amount: Number(amount),
      p_utr: (utr || '').trim(),
      p_date: refundDate,
      p_proof: Boolean(attachProof),
    });
    if (error) return { data: null, error: toFriendlyError(error) };
    return { data: mapRefundRow(data), error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function getRefundProofSignedUrl(refundId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { url: null, error: notReady };

  try {
    const { data, error } = await supabase.functions.invoke(
      'get_signed_download_url',
      { body: { refund_id: refundId } }
    );
    if (error) {
      return {
        url: null,
        error: toFriendlyError(error, 'Unable to download refund proof.'),
      };
    }
    if (!data?.signedUrl) {
      return { url: null, error: 'Refund proof link is unavailable.' };
    }
    return { url: data.signedUrl, error: null };
  } catch (err) {
    return {
      url: null,
      error: toFriendlyError(err, 'Unable to download refund proof.'),
    };
  }
}
