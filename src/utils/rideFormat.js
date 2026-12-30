export function formatRideTime(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '—';
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }).format(d)} IST`;
}

const DAY = 86400000;
// India has no daylight saving, so adding whole days keeps the same local time.
export const REPEAT_OPTIONS = { daily: 'Next 7 days', weekdays: 'Next 5 weekdays', weekly: 'Same day, next 4 weeks' };
export function repeatDates(iso, pattern) {
  const start = new Date(iso).getTime();
  if (pattern === 'weekly') return [1, 2, 3, 4].map((n) => new Date(start + n * 7 * DAY).toISOString());
  const dates = [];
  for (let n = 1; dates.length < (pattern === 'weekdays' ? 5 : 7); n += 1) {
    const istDay = new Date(start + n * DAY + 5.5 * 3600000).getUTCDay();
    if (pattern !== 'weekdays' || (istDay !== 0 && istDay !== 6)) dates.push(new Date(start + n * DAY).toISOString());
  }
  return dates;
}

export const BOOKING_STATUS = {
  REQUESTED: { label: 'Waiting for driver', tone: 'amber' },
  CONFIRMED: { label: 'Confirmed', tone: 'green' },
  DRIVER_ARRIVED: { label: 'Driver has arrived', tone: 'green' },
  IN_PROGRESS: { label: 'Ride in progress', tone: 'blue' },
  COMPLETED: { label: 'Completed', tone: 'grey' },
  REJECTED: { label: 'Declined', tone: 'red' },
  EXPIRED: { label: 'Expired', tone: 'grey' },
  CANCELLED_BY_DRIVER: { label: 'Cancelled by driver', tone: 'red' },
  CANCELLED_BY_PASSENGER: { label: 'Cancelled by passenger', tone: 'red' },
  NO_SHOW: { label: 'No-show', tone: 'red' },
};
export const ACTIVE_BOOKING = ['CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'];
export const isLiveBooking = (status) => status === 'REQUESTED' || ACTIVE_BOOKING.includes(status);

export const LUGGAGE_LABELS = { none: 'No Luggage', small: 'Small Backpack', medium: 'Cabin Bag', large: 'Large Bag' };
export const luggageCode = (label) => Object.keys(LUGGAGE_LABELS).find((k) => LUGGAGE_LABELS[k] === label) ?? 'small';

const km = (m) => (m < 1000 ? `${Math.max(0, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(1)} km`);

// One plain sentence about why a ride was suggested, using only numbers the search returned.
export function explainMatch(ride) {
  if (ride.pickup_walk_meters == null || ride.drop_walk_meters == null) return '';
  const time = ride.time_gap_minutes < 5 ? 'leaves when you asked' : `leaves ${ride.time_gap_minutes} min from your chosen time`;
  return `The route passes ${km(ride.pickup_walk_meters)} from your pickup and ${km(ride.drop_walk_meters)} from your drop, and ${time}.`;
}
