export function formatRideTime(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '—';
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }).format(d)} IST`;
}

const inIndia = (options) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const CLOCK = inIndia({ hour: 'numeric', minute: '2-digit', hour12: true });
const DAY_NAME = inIndia({ weekday: 'short', day: 'numeric', month: 'short' });
const DAY_YEAR = inIndia({ day: 'numeric', month: 'short', year: 'numeric' });
const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
export const istDate = (iso = Date.now()) => DAY_KEY.format(new Date(iso)); // 2027-01-10
export const formatClock = (iso) => (iso ? CLOCK.format(new Date(iso)) : '');
// "Today", "Tomorrow" or "Sun, 10 Jan", in India time.
export function formatDay(iso) {
  if (!iso) return '';
  const key = istDate(iso);
  if (key === istDate()) return 'Today';
  if (key === istDate(Date.now() + 86400000)) return 'Tomorrow';
  if (key === istDate(Date.now() - 86400000)) return 'Yesterday';
  // Another year is named, except for trips in the next weeks across New Year.
  return (key.slice(0, 4) === istDate().slice(0, 4) || Math.abs(new Date(iso) - Date.now()) < 30 * 86400000 ? DAY_NAME : DAY_YEAR).format(new Date(iso));
}
export function formatAgo(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return formatDay(iso);
}
// The same inside a sentence: "asked yesterday", but "asked Sun, 27 Dec".
export const ago = (iso) => formatAgo(iso).replace(/^(Just|Today|Yesterday|Tomorrow)/, (w) => w.toLowerCase());
export const formatKm = (meters) => (meters == null ? '' : meters < 1000 ? `${Math.round(meters / 50) * 50} m` : `${(meters / 1000).toFixed(1)} km`);
export function formatDuration(seconds) {
  if (seconds == null) return '';
  const min = Math.max(1, Math.round(seconds / 60));
  return min < 60 ? `${min} mins` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

// For <input type="datetime-local">: Indian time, whatever the phone is set to.
export const istInput = (iso) => new Date(new Date(iso).getTime() + 5.5 * 3600000).toISOString().slice(0, 16);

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
// Steps in the history of a booking that are not a state of their own.
export const BOOKING_STEP = { DRIVER_ARRIVING: 'Driver is on the way', DISPUTED: 'Asked us to check' };
export const ACTIVE_BOOKING = ['CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'];
export const isLiveBooking = (status) => status === 'REQUESTED' || ACTIVE_BOOKING.includes(status);

export const LUGGAGE_LABELS = { none: 'No Luggage', small: 'Small Backpack', medium: 'Cabin Bag', large: 'Large Bag' };
export const luggageCode = (label) => Object.keys(LUGGAGE_LABELS).find((k) => LUGGAGE_LABELS[k] === label) ?? 'small';


// Plain reasons why a ride was suggested, using only numbers the search returned.
export function explainMatch(ride) {
  if (ride.pickup_walk_meters == null || ride.drop_walk_meters == null) return '';
  const time = ride.time_gap_minutes < 5 ? 'leaves when you asked' : `leaves ${ride.time_gap_minutes} min from your chosen time`;
  return `The route passes ${formatKm(ride.pickup_walk_meters)} from your pickup and ${formatKm(ride.drop_walk_meters)} from your drop, and ${time}.`;
}
// The longest detour decides whether the driver comes to the passenger or the passenger walks.
export function meetingAdvice(ride) {
  const off = Math.max(ride.pickup_walk_meters ?? 0, ride.drop_walk_meters ?? 0);
  if (ride.pickup_walk_meters == null || off < 200) return '';
  if (off <= (ride.max_detour_meters ?? 0)) return `The driver accepts a detour of up to ${formatKm(ride.max_detour_meters)}, so they can come to you.`;
  return ride.max_detour_meters ? `The driver goes up to ${formatKm(ride.max_detour_meters)} out of the way. Agree on a meeting point nearer to the route.` : 'The driver does not leave the route. You walk to a meeting point on it.';
}

export const VEHICLE_LABELS = { motorcycle: 'Motorcycle', scooter: 'Scooter', electric_motorcycle: 'Electric motorcycle', electric_scooter: 'Electric scooter', hatchback: 'Hatchback', sedan: 'Sedan', suv: 'SUV', muv: 'MUV', electric_car: 'Electric car', other_passenger_car: 'Car' };
export const isTwoWheeler = (type) => /motorcycle|scooter/.test(type || '');
export const RIDE_STATUS = {
  DRAFT: { label: 'Draft', tone: 'grey' }, PUBLISHED: { label: 'Published', tone: 'green' }, FULL: { label: 'Full', tone: 'blue' }, IN_PROGRESS: { label: 'In progress', tone: 'blue' },
  COMPLETED: { label: 'Completed', tone: 'grey' }, CANCELLED: { label: 'Cancelled', tone: 'red' }, EXPIRED: { label: 'Expired', tone: 'grey' }, OPEN: { label: 'Looking for a driver', tone: 'amber' }, MATCHED: { label: 'Seat booked', tone: 'green' },
};

// The full date, for receipts and prices that are read again much later.
export const formatDate = (value) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
