import { supabase } from '../lib/supabase';
import { readableRideError } from './rideRpc';

const COLUMNS = 'id, label, name, address, state, lat, lon';

export async function getSavedPlaces() {
  if (!supabase) return [];
  const { data: session } = await supabase.auth.getSession();
  if (!session?.session) return [];
  const { data } = await supabase.from('ride_saved_places').select(COLUMNS).order('created_at');
  return data ?? [];
}

export async function savePlace(label, place) {
  const { data: session } = await supabase.auth.getSession();
  const { error } = await supabase.from('ride_saved_places').insert({
    user_id: session?.session?.user?.id, label: label.trim(), name: place.displayName, address: place.formattedAddress || place.displayName,
    state: place.state ?? null, lat: place.latitude, lon: place.longitude,
  });
  return { error: readableRideError(error?.message) };
}

export async function removePlace(id) {
  const { error } = await supabase.from('ride_saved_places').delete().eq('id', id);
  return { error: readableRideError(error?.message) };
}

export const toLocation = (p) => ({ displayName: p.name, formattedAddress: p.address, state: p.state, latitude: p.lat, longitude: p.lon, countryCode: 'in' });
