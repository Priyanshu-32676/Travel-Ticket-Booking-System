// The flight a quotation is made for, and what the customer asked for, in words. The website has the same lists in src/utils/flight.js.
import { FlightOffer, FlightWish } from './types.ts';

const WORDS: Record<string, string> = {
  economy: 'Economy', premium_economy: 'Premium economy', business: 'Business', first: 'First class',
  cabin: 'Cabin bag only', checked: 'Cabin bag and checked bag', extra: 'Extra checked baggage',
};
const text = (v?: string | null) => (v ?? '').trim();

export function airportTime(value?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(value ?? '');
  if (!m) return '';
  return `${new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${m[4]}`;
}

export const wishRows = (f?: FlightWish | null): Array<[string, string]> => (f ? [
  ['Cabin class', WORDS[text(f.cabin)] ?? ''], ['Baggage', WORDS[text(f.baggage)] ?? ''], ['Airline wish', text(f.airline)],
] : []);

export const offerRows = (o?: FlightOffer | null): Array<[string, string]> => (o ? [
  ['Flight', [text(o.airline), text(o.flight_number)].filter(Boolean).join(' ')],
  ['Departure (local time)', airportTime(o.departs_at)], ['Arrival (local time)', airportTime(o.arrives_at)],
  ['Cabin class', WORDS[text(o.cabin)] ?? ''], ['Stops', text(o.stops)], ['Baggage', text(o.baggage)],
  ['Return flight', text(o.return_flight)], ['Cancellation rules', text(o.cancellation)],
] : []);
