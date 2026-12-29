import { supabase } from '../lib/supabase';
import { TWO_WHEELER_TYPES } from './rideVehicleService';

export function computeMaxOfferableSeats(vehicle, existingOccupants = 1) {
  if (!vehicle) return 0;
  const raw = Math.max(0, Number(vehicle.registered_seating_capacity || 0) - Number(existingOccupants || 1));
  return TWO_WHEELER_TYPES.includes(vehicle.vehicle_type) ? Math.min(1, raw) : raw;
}

export async function createRide(payload) {
  const { data, error } = await supabase.rpc('create_ride', {
    p_vehicle_id: payload.vehicleId,
    p_pickup_name: payload.pickup.displayName,
    p_pickup_address: payload.pickup.formattedAddress,
    p_pickup_lat: payload.pickup.latitude,
    p_pickup_lon: payload.pickup.longitude,
    p_dest_name: payload.destination.displayName,
    p_dest_address: payload.destination.formattedAddress,
    p_dest_lat: payload.destination.latitude,
    p_dest_lon: payload.destination.longitude,
    p_departure_at: payload.departureAt,
    p_existing_occupants: Number(payload.existingOccupants),
    p_seats_offered: Number(payload.seatsOffered),
    p_max_detour_meters: Number(payload.maxDetourMeters ?? 0),
    p_visibility: payload.visibility ?? 'PUBLIC',
    p_helmet_available: Boolean(payload.helmetAvailable),
  });
  return { data, error: error?.message ?? null };
}

export async function updateRide(rideId, payload) {
  const { data, error } = await supabase.rpc('update_ride', {
    p_ride_id: rideId,
    p_departure_at: payload.departureAt ?? null,
    p_seats_offered: payload.seatsOffered ?? null,
    p_waiting_time_minutes: payload.waitingTimeMinutes ?? null,
    p_notes: payload.notes ?? null,
  });
  return { data, error: error?.message ?? null };
}

export async function publishRide(rideId) {
  const { data, error } = await supabase.rpc('publish_ride', { p_ride_id: rideId });
  return { data, error: error?.message ?? null };
}

export async function getRideDetails(rideId) {
  const { data, error } = await supabase.rpc('get_ride_details', { p_ride_id: rideId });
  return { data, error: error?.message ?? null };
}

export async function getMyRides() {
  const { data, error } = await supabase.rpc('get_my_rides');
  return { data: data ?? [], error: error?.message ?? null };
}

export async function cancelRide(rideId, reason) {
  const { data, error } = await supabase.rpc('cancel_ride', { p_ride_id: rideId, p_reason: reason });
  return { data, error: error?.message ?? null };
}
