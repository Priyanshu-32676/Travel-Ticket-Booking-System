// Sample answers of the server, for the RideMate tests only.
const vehicle = (id, vehicle_type, manufacturer, model, registration_number, registered_seating_capacity, verification_status = 'approved') => ({
  id, vehicle_type, manufacturer, model, registration_number, registered_seating_capacity, verification_status, vehicle_colour: 'White', fuel_type: 'Petrol', is_active: true,
});
export const VEHICLES = [
  vehicle('veh-1', 'motorcycle', 'Honda', 'CB350', 'AP39AB1234', 2),
  vehicle('veh-3', 'hatchback', 'Maruti Suzuki', 'Swift', 'AP39GH7890', 5),
  vehicle('veh-4', 'suv', 'Toyota', 'Innova Crysta', 'AP39JK1122', 7),
  vehicle('veh-5', 'suv', 'Hyundai', 'Creta', 'AP39CD5678', 5, 'pending'),
  vehicle('veh-6', 'suv', 'Tata', 'Nexon', 'AP39LM3344', 5),
];
// As get_my_ride_verification answers: every vehicle with the state of each paper and photo.
export const VERIFIED_VEHICLES = VEHICLES.map((v) => ({ ...v, checks: ['details', 'photo_front', 'photo_rear', 'photo_side', 'rc', 'insurance', 'pollution'].map((item) => ({
  item, required: true, status: item === 'details' ? v.verification_status : item === 'insurance' && v.id === 'veh-6' ? 'expired' : 'approved', expires_at: item === 'insurance' ? (v.id === 'veh-6' ? '2025-01-15' : '2099-01-01') : null })) }));
const inHours = (h) => new Date(Date.now() + h * 3600000).toISOString();
export const RIDES = [
  {
    id: 'c1', ride_id: 'c1', ride_reference: 'RM-2026-101', status: 'PUBLISHED', driver_name: 'Arjun', driver_verified: true, driver_rating: 4.8, driver_review_count: 12, vehicle_type: 'motorcycle', manufacturer: 'Honda', model: 'CB350',
    masked_registration: 'AP 39 ** 1234', pickup_name: 'KL University Main Gate', destination_name: 'Vijayawada Junction', pickup_lat: 16.44, pickup_lon: 80.62, dest_lat: 16.52, dest_lon: 80.62, departure_at: inHours(2), duration_minutes: 28, distance_km: 14.2, remaining_seats: 1, helmet_available: true, luggage_allowance: 'small', pickup_walk_meters: 120, drop_walk_meters: 180,
  },
  {
    id: 'c4', ride_id: 'c4', ride_reference: 'RM-2026-104', status: 'PUBLISHED', driver_name: 'Vikram', driver_verified: true, driver_rating: null, driver_review_count: 0, vehicle_type: 'suv', manufacturer: 'Toyota', model: 'Innova Crysta',
    masked_registration: 'AP 39 ** 1122', pickup_name: 'KL University Main Gate', destination_name: 'Guntur Railway Station', pickup_lat: 16.44, pickup_lon: 80.62, dest_lat: 16.31, dest_lon: 80.44, departure_at: inHours(8), duration_minutes: 40, distance_km: 24.5, remaining_seats: 5, ac_available: true, luggage_allowance: 'medium', pickup_walk_meters: 100, drop_walk_meters: 150,
  },
];
