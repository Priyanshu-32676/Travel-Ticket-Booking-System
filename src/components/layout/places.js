import { Car, CircleUserRound, Home, Luggage } from 'lucide-react';

const C = '/customer', R = '/customer/ridemate';
// The four places of the whole product, for train and flight tickets and for shared rides alike.
export const PLACES = [
  { to: C, label: 'Home', icon: Home }, { to: `${C}/bookings`, label: 'Trips', icon: Luggage },
  { to: R, label: 'RideMate', icon: Car, ride: true }, { to: `${C}/profile`, label: 'Account', icon: CircleUserRound },
];
const plain = (path) => path.replace(/\/+$/, '') || '/';
const TRIPS = /^\/customer\/(bookings(\/[^/]+.*)?|tickets|history|ridemate\/(rides|bookings|trip)(\/.*)?)$/;
const ACCOUNT = /^\/customer\/(profile(\/.*)?|payments|refunds|notifications|ridemate\/(account|payments|verification|vehicles(\/.*)?|safety|notifications))$/;
// Which of the four places a page belongs to.
export function placeOf(path) {
  const p = plain(path);
  if (p === `${C}/bookings/new`) return C;
  return TRIPS.test(p) ? `${C}/bookings` : ACCOUNT.test(p) ? `${C}/profile` : p.startsWith(R) ? R : C;
}
export const isPlace = (path) => PLACES.some((i) => i.to === plain(path)) || plain(path) === `${R}/drive`;
// A form or one single thing has the whole screen: its own button stands at the bottom instead of the four places.
export const hasPlaces = (path) => !/^\/customer\/(bookings\/.+|profile\/.+|ridemate\/(offer|join|request|vehicles\/new|trip\/.+|rides\/.+|bookings\/.+))$/.test(plain(path));

const TITLES = [
  [/^\/customer\/bookings$/, 'Trips'], [/bookings\/new$/, 'Book a ticket'], [/payment-success$/, 'Payment'], [/^\/customer\/bookings\//, 'Your booking'], [/\/tickets$/, 'My tickets'], [/^\/customer\/payments$/, 'Payments'], [/\/refunds$/, 'Refunds'],
  [/\/history$/, 'Travel history'], [/\/offers$/, 'Offers'], [/\/notifications$/, 'Notifications'], [/profile\/edit$/, 'Personal details'], [/^\/customer\/profile$/, 'Account'], [/live-train-status$/, 'Live train status'],
  [/ridemate\/find$/, 'Find a ride'], [/ridemate\/offer$/, 'Offer a ride'], [/ridemate\/request$/, 'Request a ride'], [/ridemate\/rides$/, 'My rides'], [/ridemate\/rides\//, 'Ride'], [/ridemate\/bookings\//, 'Your ride'], [/ridemate\/messages$/, 'Messages'],
  [/vehicles\/new$/, 'Add a vehicle'], [/vehicles$/, 'My vehicles'], [/verification$/, 'Verification'], [/ridemate\/payments$/, 'Ride payments'], [/safety$/, 'Safety Centre'], [/ridemate\/account$/, 'RideMate profile'], [/join$/, 'Join RideMate'],
];
export const titleOf = (path) => TITLES.find(([t]) => t.test(plain(path)))?.[1] ?? '';

// One level up, for the arrow on a phone.
export function placeAbove(path) {
  const p = plain(path);
  if (isPlace(p)) return null;
  const inBooking = /^(\/customer\/bookings\/[^/]+)\/.+/.exec(p);
  if (inBooking) return inBooking[1];
  if (/^\/customer\/bookings\/(?!new$)/.test(p)) return `${C}/bookings`;
  if (/vehicles\/new$/.test(p)) return `${R}/vehicles`;
  if (/ridemate\/(rides|bookings)\//.test(p)) return `${C}/bookings`;
  return placeOf(p);
}
