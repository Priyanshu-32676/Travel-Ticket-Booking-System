// The words for the flight details that the database keeps as short codes.
export const CABINS = [['economy', 'Economy'], ['premium_economy', 'Premium economy'], ['business', 'Business'], ['first', 'First class']];
export const TIMES = [['any', 'Any time'], ['morning', 'Morning (5 am to 12 pm)'], ['afternoon', 'Afternoon (12 pm to 5 pm)'], ['evening', 'Evening (5 pm to 9 pm)'], ['night', 'Night (9 pm to 5 am)']];
export const STOPS = [['any', 'Any flight'], ['nonstop', 'Non-stop only']];
export const BAGGAGE = [['cabin', 'Cabin bag only'], ['checked', 'Cabin bag and checked bag'], ['extra', 'Extra checked baggage']];
export const FLEXIBLE = [['0', 'Exactly this date'], ['1', '1 day earlier or later'], ['2', '2 days earlier or later'], ['3', '3 days earlier or later']];
export const NEW_FLIGHT = { cabin: 'economy', time: 'any', stops: 'any', baggage: 'checked', flexible_days: '0', airline: '' };
export const NEW_OFFER = { airline: '', flight_number: '', departs_at: '', arrives_at: '', cabin: 'economy', stops: 'Non-stop', baggage: '', return_flight: '', cancellation: '' };

const word = (list, value) => list.find(([v]) => v === String(value))?.[1] || '';

// The time on a ticket is the time at the airport. It is shown as written, whatever the clock of the reader says.
export function airportTime(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(value || '');
  if (!m) return '';
  return `${new Date(Date.UTC(+m[1], m[2] - 1, +m[3])).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${m[4]}`;
}

export const wishRows = (f) => (f ? [
  ['Cabin class', word(CABINS, f.cabin)], ['Departure time', word(TIMES, f.time)], ['Stops', word(STOPS, f.stops)], ['Baggage', word(BAGGAGE, f.baggage)],
  ['Date', word(FLEXIBLE, f.flexible_days)], ['Airline wish', (f.airline || '').trim()],
].filter(([, v]) => v) : []);

export const offerRows = (o) => (o ? [
  ['Flight', [o.airline, o.flight_number].filter(Boolean).join(' ')], ['Departure (local time)', airportTime(o.departs_at)], ['Arrival (local time)', airportTime(o.arrives_at)],
  ['Cabin class', word(CABINS, o.cabin)], ['Stops', o.stops], ['Baggage', o.baggage], ['Return flight', o.return_flight],
].filter(([, v]) => v) : []);
