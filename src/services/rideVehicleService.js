import { rideRpc } from './rideRpc';

export const TWO_WHEELER_TYPES = ['motorcycle', 'scooter', 'electric_motorcycle', 'electric_scooter'];
export const FOUR_WHEELER_TYPES = ['hatchback', 'sedan', 'suv', 'muv', 'electric_car', 'other_passenger_car'];

export const VEHICLE_CATEGORIES = [
  { value: 'motorcycle', label: 'Motorcycle', group: 'Two-Wheeler', maxCapacity: 2 },
  { value: 'scooter', label: 'Scooter', group: 'Two-Wheeler', maxCapacity: 2 },
  { value: 'electric_motorcycle', label: 'Electric Motorcycle', group: 'Two-Wheeler', maxCapacity: 2 },
  { value: 'electric_scooter', label: 'Electric Scooter', group: 'Two-Wheeler', maxCapacity: 2 },
  { value: 'hatchback', label: 'Hatchback', group: 'Four-Wheeler', maxCapacity: 5 },
  { value: 'sedan', label: 'Sedan', group: 'Four-Wheeler', maxCapacity: 5 },
  { value: 'suv', label: 'SUV', group: 'Four-Wheeler', maxCapacity: 7 },
  { value: 'muv', label: 'MUV', group: 'Four-Wheeler', maxCapacity: 9 },
  { value: 'electric_car', label: 'Electric Car', group: 'Four-Wheeler', maxCapacity: 7 },
  { value: 'other_passenger_car', label: 'Other Passenger Car', group: 'Four-Wheeler', maxCapacity: 9 },
];

export async function registerRideVehicle(payload) {
  return rideRpc('register_ride_vehicle', {
    p_vehicle_type: payload.vehicleType,
    p_manufacturer: payload.manufacturer,
    p_model: payload.model,
    p_registration_number: payload.registrationNumber,
    p_vehicle_colour: payload.vehicleColour,
    p_fuel_type: payload.fuelType,
    p_registered_seating_capacity: Number(payload.registeredSeatingCapacity),
  });
}

export async function getMyRideVehicles() {
  const { data, error } = await rideRpc('get_my_ride_vehicles');
  return { data: data ?? [], error };
}
export const updateRideVehicle = (vehicleId, colour) => rideRpc('update_ride_vehicle', { p_vehicle_id: vehicleId, p_vehicle_colour: colour });
export const deactivateRideVehicle = (vehicleId) => rideRpc('deactivate_ride_vehicle', { p_vehicle_id: vehicleId });
