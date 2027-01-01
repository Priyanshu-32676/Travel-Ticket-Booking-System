import { formatClock, formatDay, isTwoWheeler } from './rideFormat';
import { getDefaultFutureIST, istIso } from './rideOffer';

export const VEHICLE_FILTERS = { any: 'Any vehicle', cars: 'Car', bikes: 'Bike or scooter', motorcycle: 'Motorcycle', scooter: 'Scooter', electric: 'Electric', car: 'Hatchback or sedan', suv: 'SUV or MUV' };
export const TIME_FILTERS = { any: 'Any time', early: 'Before 8 am', morning: '8 am to 12 noon', afternoon: '12 noon to 5 pm', evening: '5 pm to 9 pm', night: 'After 9 pm' };
export const NO_FILTERS = { vehicle: 'any', time: 'any', walk: 5000, rating: 0, luggage: 'none', free: false, instant: false, helmet: false, ac: false };
export const SORTS = { best: 'Best match', earliest: 'Earliest first', nearest: 'Nearest pickup', rating: 'Highest rated', seats: 'Most seats' };
const LUGGAGE = ['none', 'small', 'medium', 'large'];
const HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false });
const HOURS = { early: [0, 8], morning: [8, 12], afternoon: [12, 17], evening: [17, 21], night: [21, 24] };

const VEHICLE_TEST = {
  any: () => true, cars: (t) => !isTwoWheeler(t), bikes: (t) => isTwoWheeler(t), motorcycle: (t) => /motorcycle/.test(t), scooter: (t) => /scooter/.test(t), electric: (t) => /electric/.test(t),
  suv: (t) => /^(suv|muv)$/.test(t), car: (t) => !isTwoWheeler(t) && !/^(suv|muv)$/.test(t),
};
export function filterRides(rides, f, seats = 1) {
  return rides.filter((r) => {
    const hour = Number(HOUR.format(new Date(r.departure_at))) % 24;
    return (r.remaining_seats ?? 0) >= seats && VEHICLE_TEST[f.vehicle](r.vehicle_type ?? '')
      && (f.time === 'any' || (hour >= HOURS[f.time][0] && hour < HOURS[f.time][1]))
      && (r.pickup_walk_meters == null || r.pickup_walk_meters <= f.walk)
      && (!f.rating || (r.driver_rating ?? 0) >= f.rating)
      && LUGGAGE.indexOf(r.luggage_allowance ?? 'none') >= LUGGAGE.indexOf(f.luggage)
      && (!f.free || !r.cost_paise) && (!f.instant || r.instant_booking)
      && (!f.helmet || !isTwoWheeler(r.vehicle_type) || r.helmet_available) && (!f.ac || r.ac_available);
  });
}
export const countFilters = (f) => Object.keys(NO_FILTERS).filter((k) => f[k] !== NO_FILTERS[k]).length;

export function sortRides(rides, sort) {
  const by = {
    earliest: (a, b) => new Date(a.departure_at) - new Date(b.departure_at), nearest: (a, b) => (a.pickup_walk_meters ?? 1e9) - (b.pickup_walk_meters ?? 1e9),
    rating: (a, b) => (b.driver_rating ?? 0) - (a.driver_rating ?? 0), seats: (a, b) => (b.remaining_seats ?? 0) - (a.remaining_seats ?? 0),
  }[sort];
  return by ? [...rides].sort(by) : rides; // the database already sorts by best match
}

export function startingSearch(chosen = {}) {
  const soon = getDefaultFutureIST(60);
  return { pickup: chosen.pickup ?? null, destination: chosen.destination ?? null, journeyDate: chosen.journeyDate ?? soon.date, preferredTime: chosen.preferredTime ?? soon.time, requiredSeats: chosen.requiredSeats ?? 1 };
}
export const describeSearch = (s) => `${formatDay(istIso(s.journeyDate, s.preferredTime))}, ${formatClock(istIso(s.journeyDate, s.preferredTime))}, ${s.requiredSeats} seat${s.requiredSeats > 1 ? 's' : ''}`;

// Recent searches stay in this browser tab only, one list per member.
const key = (userId) => `ridemate_recent_${userId || 'anon'}`;
export function getRecentSearches(userId) {
  try { return JSON.parse(sessionStorage.getItem(key(userId))) ?? []; } catch { return []; }
}
export function addRecentSearch(userId, { pickup, destination }) {
  const same = (a, b) => Math.abs(a.latitude - b.latitude) < 1e-4 && Math.abs(a.longitude - b.longitude) < 1e-4;
  const list = [{ pickup, destination }, ...getRecentSearches(userId).filter((r) => !same(r.pickup, pickup) || !same(r.destination, destination))].slice(0, 4);
  try { sessionStorage.setItem(key(userId), JSON.stringify(list)); } catch { /* storage is full or blocked */ }
}
// The single places of those searches, newest first.
export function getRecentPlaces(userId, only) {
  const all = getRecentSearches(userId).flatMap((r) => (only ? [r[only]] : [r.destination, r.pickup]));
  return all.filter((p, i) => p?.latitude != null && all.findIndex((q) => Math.abs(q.latitude - p.latitude) < 1e-4 && Math.abs(q.longitude - p.longitude) < 1e-4) === i).slice(0, 5);
}
