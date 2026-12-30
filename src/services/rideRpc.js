import { supabase } from '../lib/supabase';

// Database errors look like "SEATS_UNAVAILABLE: Not enough seats are left". Show only the sentence.
export function readableRideError(message) {
  if (!message) return null;
  const text = String(message).replace(/^[A-Z][A-Z_]+:\s*/, '');
  if (/^[A-Z_]+$/.test(text)) return 'This action is not allowed.';
  if (/permission denied|violates|does not exist|schema cache/i.test(text)) return 'Something went wrong. Please try again.';
  return text;
}

export async function rideRpc(name, args) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await supabase.rpc(name, args);
  return { data: data ?? null, error: readableRideError(error?.message) };
}
