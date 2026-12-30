export function isRideMateEnabled() {
  return String(import.meta.env.VITE_RIDEMATE_ENABLED ?? 'false').toLowerCase() === 'true';
}
