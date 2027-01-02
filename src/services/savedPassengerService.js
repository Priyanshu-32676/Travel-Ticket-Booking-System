import { supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

const YEAR = 365.25 * 86400000;
// The age was right on the day it was saved, so whole years since then are added.
export const ageNow = (row, now = Date.now()) => row.age + Math.max(0, Math.floor((now - new Date(row.saved_at)) / YEAR));
const toPassenger = (row) => ({ id: row.id, fullName: row.full_name, age: String(ageNow(row)), gender: row.gender, passengerType: row.passenger_type, berthPreference: row.berth_preference || 'No preference' });

export async function getSavedPassengers() {
  if (!supabase) return { data: [], error: null };
  try {
    const { data, error } = await supabase.from('saved_passengers').select('id, full_name, age, gender, passenger_type, berth_preference, saved_at').order('full_name');
    return { data: (data ?? []).map(toPassenger), error: error ? toFriendlyError(error) : null };
  } catch (err) { return { data: [], error: toFriendlyError(err) }; }
}
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// Adds the ones that are not kept yet. Called only after the customer ticked the box.
export async function savePassengers(passengers, known = []) {
  const fresh = passengers.filter((p, i) => !known.some((k) => same(k.fullName, p.fullName)) && passengers.findIndex((q) => same(q.fullName, p.fullName)) === i);
  if (!supabase || !fresh.length) return { error: null };
  const { error } = await supabase.from('saved_passengers').insert(fresh.map((p) => ({ full_name: p.fullName.trim(), age: Number(p.age), gender: p.gender, passenger_type: p.passengerType, berth_preference: p.berthPreference || null })));
  return { error: error ? (/LIMIT_REACHED/.test(error.message) ? 'You can keep 12 passengers. Remove one in your profile first.' : toFriendlyError(error)) : null };
}
export async function removeSavedPassenger(id) {
  const { error } = await supabase.from('saved_passengers').delete().eq('id', id);
  return { error: error ? toFriendlyError(error) : null };
}
