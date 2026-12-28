import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

function assertSupabaseReady() {
  if (!isSupabaseConfigured || !supabase) {
    return 'Service configuration is not ready yet. Please try again later.';
  }
  return null;
}

export async function getBookingFeedback(bookingId) {
  const notReady = assertSupabaseReady();
  if (notReady) return { data: null, error: notReady };

  try {
    const { data, error } = await supabase
      .from('booking_feedback')
      .select('booking_id, rating, comment, skipped, created_at')
      .eq('booking_id', bookingId)
      .maybeSingle();

    if (error) return { data: null, error: toFriendlyError(error) };
    return { data: data || null, error: null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export async function submitBookingFeedback({
  bookingId,
  rating = null,
  comment = null,
  skipped = false,
}) {
  const notReady = assertSupabaseReady();
  if (notReady) {
    return { data: null, error: notReady, alreadySubmitted: false };
  }

  try {
    const { data, error } = await supabase.rpc('submit_booking_feedback', {
      p_booking_id: bookingId,
      p_rating: skipped ? null : rating,
      p_comment: skipped ? null : comment?.trim() || null,
      p_skipped: Boolean(skipped),
    });

    if (error) {
      const rawMessage = (error.message || '').toLowerCase();
      const alreadySubmitted = rawMessage.includes('already submitted');
      return {
        data: null,
        error: toFriendlyError(error),
        alreadySubmitted,
      };
    }

    return { data: data || null, error: null, alreadySubmitted: false };
  } catch (err) {
    return { data: null, error: toFriendlyError(err), alreadySubmitted: false };
  }
}
