import { withAcceptance } from './ridePolicyService';
import { rideRpc } from './rideRpc';
import { TWO_WHEELER_TYPES } from './rideVehicleService';

export function computeMaxOfferableSeats(vehicle, existingOccupants = 1) {
  if (!vehicle) return 0;
  const raw = Math.max(0, Number(vehicle.registered_seating_capacity || 0) - Number(existingOccupants || 1));
  return TWO_WHEELER_TYPES.includes(vehicle.vehicle_type) ? Math.min(1, raw) : raw;
}

export async function createRide(payload) {
  return rideRpc('create_ride', {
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
    p_visibility: payload.communityId ? 'COLLEGE_ONLY' : 'PUBLIC',
    p_helmet_available: Boolean(payload.helmetAvailable),
    p_community_id: payload.communityId || null,
  });
}

export async function updateRide(rideId, payload) {
  return rideRpc('update_ride', {
    p_ride_id: rideId,
    p_departure_at: payload.departureAt ?? null,
    p_seats_offered: payload.seatsOffered ?? null,
    p_waiting_time_minutes: payload.waitingTimeMinutes ?? null,
    p_notes: payload.notes ?? null,
    p_options: payload.options ?? null,
  });
}
// A draft can change its places, vehicle and seats. A published ride first goes back to a draft (reopenRide).
export const changeRideDraft = (rideId, changes) => rideRpc('change_ride_draft', { p_ride_id: rideId, p_changes: changes });
export const reopenRide = (rideId) => rideRpc('reopen_ride', { p_ride_id: rideId });
export const getRideForEdit = (rideId) => rideRpc('get_ride_for_edit', { p_ride_id: rideId });

export async function publishRide(rideId) {
  return withAcceptance('publish', rideId, () => rideRpc('publish_ride', { p_ride_id: rideId }));
}

export async function getRideDetails(rideId) {
  const { data, error } = await rideRpc('get_ride_details', { p_ride_id: rideId });
  return { data: toRideCard(data), error };
}

export async function cancelRide(rideId, reason) {
  return rideRpc('cancel_ride', { p_ride_id: rideId, p_reason: reason });
}

// The database sends one nested driver object; the ride cards read flat fields.
export function toRideCard(ride) {
  if (!ride?.driver) return ride;
  const { driver } = ride;
  return {
    ...ride,
    status: String(ride.status ?? 'published').toLowerCase(),
    driver_name: driver.name,
    driver_initials: String(driver.name || 'M').slice(0, 2).toUpperCase(),
    driver_verified: Boolean(driver.verified),
    driver_rating: driver.rating,
    driver_review_count: driver.review_count,
    driver_completed_rides: driver.completed_rides,
  };
}

export async function getMatchingRides({ pickupLat, pickupLon, destLat, destLon, desiredDepartureAt, requiredSeats = 1, radiusMeters = 5000, windowMinutes = 180, offset = 0 }) {
  const { data, error } = await rideRpc('get_matching_rides', {
    p_pickup_lat: pickupLat,
    p_pickup_lon: pickupLon,
    p_dest_lat: destLat,
    p_dest_lon: destLon,
    p_desired_departure_at: desiredDepartureAt,
    p_required_seats: Number(requiredSeats),
    p_radius_meters: Number(radiusMeters),
    p_window_minutes: Number(windowMinutes),
    p_offset: offset,
  });
  return { data: (data ?? []).map(toRideCard), error };
}

// Saves the road route, the stops and the preferences that create_ride does not take.
export async function configureRide(rideId, options) {
  return rideRpc('configure_ride', {
    p_ride_id: rideId,
    p_route: null, // the database uses the route the server fetched
    p_options: options,
  });
}

export const cancelRideSeries = (rideId, reason) => rideRpc('cancel_ride_series', { p_ride_id: rideId, p_reason: reason });
export const changeRideTime = (rideId, departureAt) => rideRpc('update_ride', { p_ride_id: rideId, p_departure_at: departureAt });

// Passengers who want this route, and the drivers who invited me.
export async function getRequestsForRide(rideId) {
  const { data, error } = await rideRpc('get_requests_for_ride', { p_ride_id: rideId });
  return { data: data ?? [], error };
}
// `suggest` may hold { pickup, drop, note }: a better meeting point on the route, and a few words.
export const inviteRideRequest = (rideId, requestId, suggest = null) => rideRpc('invite_ride_request', { p_ride_id: rideId, p_request_id: requestId, p_suggest: suggest });
export const withdrawRideInvite = (requestId, rideId) => rideRpc('withdraw_ride_invite', { p_request_id: requestId, p_ride_id: rideId });
export const acceptRideInvite = (requestId, rideId, idempotencyKey) => withAcceptance('booking', rideId, () => rideRpc('accept_ride_invite', { p_request_id: requestId, p_ride_id: rideId, p_idempotency_key: idempotencyKey }));
export async function getMySentRideInvites() {
  const { data, error } = await rideRpc('get_my_sent_ride_invites');
  return { data: data ?? [], error };
}
export async function getNearbyRideRequests(lat, lon, radiusMeters) {
  const { data, error } = await rideRpc('get_nearby_ride_requests', { p_lat: lat, p_lon: lon, p_radius_meters: radiusMeters });
  return { data: data ?? [], error };
}
export async function getMyRideInvites() {
  const { data, error } = await rideRpc('get_my_ride_invites');
  return { data: data ?? [], error };
}

export const repeatRide = (rideId, departures) => withAcceptance('publish', rideId, () => rideRpc('repeat_ride', { p_ride_id: rideId, p_departures: departures }));

export async function getMyRides() {
  const { data, error } = await rideRpc('get_my_rides');
  return { data: data ?? [], error };
}

export async function createPassengerRideRequest(payload) {
  return rideRpc('create_passenger_ride_request', {
    p_pickup_name: payload.pickup.displayName,
    p_pickup_address: payload.pickup.formattedAddress || payload.pickup.displayName,
    p_pickup_lat: payload.pickup.latitude,
    p_pickup_lon: payload.pickup.longitude,
    p_dest_name: payload.destination.displayName,
    p_dest_address: payload.destination.formattedAddress || payload.destination.displayName,
    p_dest_lat: payload.destination.latitude,
    p_dest_lon: payload.destination.longitude,
    p_desired_departure_at: payload.desiredDepartureAt,
    p_required_seats: Number(payload.requiredSeats ?? 1),
    p_flex_minutes: Number(payload.flexMinutes ?? 30),
    p_visibility: payload.communityId ? 'COLLEGE_ONLY' : 'PUBLIC',
    p_vehicle: payload.vehicle || null,
    p_max_walking_meters: Number(payload.maxWalkingMeters ?? 5000),
    p_luggage: payload.luggage ?? 'none',
    p_notes: payload.notes || null,
    p_community_id: payload.communityId || null,
  });
}

export const updatePassengerRideRequest = (requestId, { requiredSeats = null, notes = null }) => rideRpc('update_passenger_ride_request', {
  p_request_id: requestId, p_required_seats: requiredSeats, p_notes: notes,
});
export const cancelPassengerRideRequest = (requestId) => rideRpc('cancel_passenger_ride_request', { p_request_id: requestId });
export async function getMyPassengerRideRequests() {
  const { data, error } = await rideRpc('get_my_passenger_ride_requests');
  return { data: data ?? [], error };
}
export const declineRideInvite = (requestId, rideId) => rideRpc('decline_ride_invite', { p_request_id: requestId, p_ride_id: rideId });

export async function getNearbyRides(lat, lon, radiusMeters = 10000) {
  const { data, error } = await rideRpc('get_nearby_rides', { p_lat: lat, p_lon: lon, p_radius_meters: radiusMeters });
  return { data: (data ?? []).map(toRideCard), error };
}
export async function getPopularRideRoutes() {
  const { data } = await rideRpc('get_popular_ride_routes');
  return data ?? [];
}
