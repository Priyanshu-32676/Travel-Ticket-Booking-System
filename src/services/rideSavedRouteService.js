import { supabase } from '../lib/supabase';
import { readableRideError } from './rideRpc';

const pack = (p) => ({ name: p.displayName, address: p.formattedAddress || p.displayName, state: p.state ?? null, lat: p.latitude, lon: p.longitude });
const unpack = (p) => ({ displayName: p.name, formattedAddress: p.address, state: p.state, latitude: p.lat, longitude: p.lon, countryCode: 'in' });

export async function getSavedRoutes() {
  if (!supabase) return [];
  const { data: session } = await supabase.auth.getSession();
  if (!session?.session) return [];
  const { data } = await supabase.from('ride_saved_routes').select('id, label, from_place, to_place').order('created_at');
  return (data ?? []).map((r) => ({ id: r.id, label: r.label, from: unpack(r.from_place), to: unpack(r.to_place) }));
}
export async function saveRoute(label, from, to) {
  const { data: session } = await supabase.auth.getSession();
  const { error } = await supabase.from('ride_saved_routes').insert({ user_id: session?.session?.user?.id, label: label.trim(), from_place: pack(from), to_place: pack(to) });
  return { error: readableRideError(error?.message) };
}
export async function removeRoute(id) {
  const { error } = await supabase.from('ride_saved_routes').delete().eq('id', id);
  return { error: readableRideError(error?.message) };
}
