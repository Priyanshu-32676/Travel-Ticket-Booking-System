import { supabase } from '../lib/supabase';

export const NO_CONNECTION = 'No connection. Check your internet and try again.';

// Database errors look like "SEATS_UNAVAILABLE: Not enough seats are left". Show only the sentence.
export function readableRideError(message) {
  if (!message) return null;
  if (/^CONFIRM_IDENTITY/.test(message)) return 'Nothing was changed, because it was not confirmed that it is you.';
  const text = String(message).replace(/^[A-Z][A-Z_]+:\s*/, '');
  if (/^[A-Z_]+$/.test(text)) return 'This action is not allowed.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) return NO_CONNECTION;
  if (/permission denied|violates|does not exist|schema cache/i.test(text)) return 'Something went wrong. Please try again.';
  return text;
}

export async function rideRpc(name, args) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await supabase.rpc(name, args);
  return { data: data ?? null, error: readableRideError(error?.message) };
}
