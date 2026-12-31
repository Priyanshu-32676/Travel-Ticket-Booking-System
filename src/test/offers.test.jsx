import { describe, expect, it } from 'vitest';
import { fromIndiaInput, offerTerms, offerTitle, toIndiaInput } from '../utils/offers';
import { travelServices } from '../utils/travelServices';

const base = { kind: 'fixed', value_paise: 10000, services: ['Train', 'Flight'], audience: 'all', each: 1 };
describe('offers', () => {
  it('says what becomes cheaper, never the ticket', () => {
    expect(offerTitle(base)).toBe('₹100 off the service fee');
    expect(offerTitle({ ...base, kind: 'percent', percent: '50.00', services: ['RideMate'] })).toBe('50% off the platform fee');
    expect(offerTitle({ ...base, of_total: true })).toBe('₹100 off the total price');
  });
  it('lists every limit', () => {
    expect(offerTerms({ ...base, services: ['Train', 'RideMate'], of_total: true, max_discount_paise: 5000, min_amount_paise: 100000, route_to: 'Delhi', audience: 'first_booking', each: 2 })).toEqual([
      'For Train, RideMate', 'On RideMate it lowers the platform fee only', 'Up to ₹50', 'From ₹1,000', 'Route: any place to Delhi', 'First booking only', '2 times for each customer']);
  });
  it('keeps Indian time in the admin forms', () => {
    expect(toIndiaInput('2026-12-31T18:30:00Z')).toBe('2027-01-01T00:00');
    expect(new Date(fromIndiaInput('2027-01-01T00:00')).toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
  it('puts the services in the order of the administrator', () => {
    const ids = travelServices(false, { featured: ['flight', 'train', 'bus', 'ridemate'], bus_text: 'Buses start in March.' });
    expect(ids.slice(0, 2).map((s) => s.id)).toEqual(['flight', 'train']);
    expect(ids.find((s) => s.id === 'bus')).toMatchObject({ text: 'Buses start in March.', soon: true });
    expect(travelServices(false, {}).map((s) => s.id).filter((id) => id !== 'bike' && id !== 'car')).toEqual(['train', 'flight', 'bus']);
  });
});
