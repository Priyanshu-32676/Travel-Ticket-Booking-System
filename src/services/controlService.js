import { supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

// Requests, bookings and money of every service between two days, and what is open right now. All money in paise.
export async function getControlNumbers(from, to) {
  if (!supabase) return { data: null, error: 'Service configuration is not ready yet. Please try again later.' };
  const { data, error } = await supabase.rpc('get_control_numbers', { p_from: from, p_to: to });
  return { data: data ?? null, error: error ? toFriendlyError(error) : null };
}
