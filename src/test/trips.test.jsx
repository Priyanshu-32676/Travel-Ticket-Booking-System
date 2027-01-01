import { beforeEach, describe, expect, it } from 'vitest';
import { filterTrips, groupOf, offeredTrip, rideTrip, ticketTrip } from '../services/tripService';
import { ageNow } from '../services/savedPassengerService';
import { addRecentRoute, clearRecentRoutes, getRecentRoutes, quickDates } from '../utils/places';
import { supportLink, timeLeft } from '../utils/support';

const now = Date.parse('2027-01-10T06:00:00Z'); const today = '2027-01-10';
const booking = { id: 'b', travel_type: 'Train', booking_reference: 'TRV-1', source: 'Agra', destination: 'Delhi', journey_date: '2027-01-20', passenger_count: 2, status: 'confirmed', created_at: '2027-01-02' };
const quote = { total_amount: 900, currency: 'INR', status: 'sent', valid_until: '2027-01-10T08:30:00Z', created_at: '2027-01-03' };
const ticket = (over) => ticketTrip({ ...booking, ...over }, today, now);
const ride = { id: 'r', vehicle_type: 'car', booking_reference: 'RB-1', pickup_name: 'A', drop_name: 'B', departure_at: '2027-01-10T20:00:00Z', created_at: '2027-01-09', seats: 1, status: 'COMPLETED' };
const pay = { booking_id: 'r', state: 'ready', enabled: true, test: false, disputed: false, amount_paise: 4550 };

describe('trips', () => {
  it('puts a ticket into the right group', () => {
    expect(ticket({}).stage).toBe('upcoming');
    expect(ticket({ journey_date: '2027-01-09' }).stage).toBe('completed');
    expect(ticket({ status: 'under_review' }).stage).toBe('open');
    expect(ticket({ status: 'cancelled' }).stage).toBe('cancelled');
    expect(ticket({ status: 'cancelled', payments: [{ status: 'verified', amount: 900, gateway_refund_state: 'processing' }] }).stage).toBe('refund');
  });
  it('asks for an answer only while the price is valid and never shows a draft', () => {
    expect(ticket({ status: 'quotation_sent', quotations: [quote] })).toMatchObject({ need: 'quotation', amount: 900, paid: false, validUntil: quote.valid_until });
    expect(ticket({ status: 'quotation_sent', quotations: [{ ...quote, valid_until: '2027-01-10T05:00:00Z' }] }).need).toBeNull();
    expect(ticket({ status: 'under_review', quotations: [{ ...quote, status: 'draft' }] }).amount).toBeNull();
    expect(ticket({ status: 'payment_pending', quotations: [quote] }).need).toBe('pay');
  });
  it('shows paid money, ticket and receipt only when they are there', () => {
    const waiting = ticket({ payments: [{ status: 'pending', amount: 900, payment_receipts: [] }] });
    expect(waiting).toMatchObject({ paid: false, receiptId: null, ticketId: null });
    const done = ticket({ payments: [{ status: 'verified', amount: 850, payment_receipts: [{ id: 'x', receipt_number: null, generation_state: 'pending' }, { id: 'y', receipt_number: 'R1', generation_state: 'ready' }] }], tickets: [{ id: 'old', ticket_number: '1', uploaded_at: '2027-01-04' }, { id: 'new', ticket_number: '2', uploaded_at: '2027-01-05' }] });
    expect(done).toMatchObject({ paid: true, amount: 850, receiptId: 'y', ticketId: 'new', pnr: '2' });
  });
  it('asks for a ride payment only if it is real and open', () => {
    expect(rideTrip(ride, pay)).toMatchObject({ need: 'pay', amount: 45.5, stage: 'completed', date: '2027-01-11', service: 'car' });
    expect(rideTrip(ride, { ...pay, test: true })).toMatchObject({ need: null, amount: null });
    expect(rideTrip(ride, { ...pay, disputed: true }).need).toBeNull();
    expect(rideTrip(ride, { ...pay, enabled: false }).need).toBeNull();
    expect(rideTrip(ride, { ...pay, state: 'refund_due' }).stage).toBe('refund');
    expect(rideTrip({ ...ride, status: 'IN_PROGRESS' }).stage).toBe('upcoming');
  });
  it('filters by service, group and words, with the next journey first', () => {
    const list = [ticket({ id: '1', journey_date: '2027-02-01' }), ticket({ id: '2', source: 'Pune', created_at: '2027-01-01' }), rideTrip({ ...ride, status: 'CONFIRMED' })];
    expect(filterTrips(list, { group: 'upcoming' }).map((t) => t.id)).toEqual(['r', '2', '1']);
    expect(filterTrips(list, { kind: 'RideMate' }).map((t) => t.id)).toEqual(['r']);
    expect(filterTrips(list, { search: ' pune ' }).map((t) => t.id)).toEqual(['2']);
    expect(filterTrips(list, {}).map((t) => t.id)).toEqual(['1', '2', 'r']);
  });
  it('puts everything that waits or is on the road into Active, and a refund into Cancelled', () => {
    expect(groupOf(ticket({}))).toBe('upcoming');
    expect(groupOf(ticket({ status: 'under_review' }))).toBe('active');
    expect(groupOf(rideTrip(ride, pay))).toBe('active');
    expect(groupOf(rideTrip({ ...ride, status: 'IN_PROGRESS' }))).toBe('active');
    expect(groupOf(rideTrip({ ...ride, status: 'CANCELLED_BY_DRIVER' }, { ...pay, state: 'refund_due' }))).toBe('cancelled');
  });
  it('shows a ride the member drives as its own kind, with the people who ask', () => {
    const r = { id: 'o', ride_reference: 'RM-1', pickup_name: 'A', destination_name: 'B', departure_at: '2027-01-12T04:00:00Z', created_at: '2027-01-09', seats_offered: 3, reserved_seats: 1, status: 'PUBLISHED' };
    expect(offeredTrip(r)).toMatchObject({ kind: 'Offered', stage: 'upcoming', need: null, seats: '1 of 3', amount: null, link: '/customer/ridemate/rides?tab=offered' });
    expect(offeredTrip(r, 2)).toMatchObject({ need: 'answer', link: '/customer/ridemate/rides?tab=requests' });
    expect(groupOf(offeredTrip({ ...r, status: 'DRAFT' }))).toBe('active');
    expect(groupOf(offeredTrip({ ...r, status: 'EXPIRED' }))).toBe('cancelled');
  });
});
describe('small helpers of the booking form', () => {
  beforeEach(() => localStorage.clear());
  it('counts the age on from the day it was saved', () => {
    expect(ageNow({ age: 30, saved_at: '2025-06-01T00:00:00Z' }, now)).toBe(31);
    expect(ageNow({ age: 30, saved_at: '2027-01-09T00:00:00Z' }, now)).toBe(30);
  });
  it('keeps four recent routes for each person', () => {
    for (const to of ['A', 'B', 'C', 'D', 'E', 'e']) addRecentRoute('me', { type: 'Train', from: 'X', to });
    expect(getRecentRoutes('me').map((r) => r.to)).toEqual(['e', 'D', 'C', 'B']);
    expect(getRecentRoutes('you')).toEqual([]);
    clearRecentRoutes('me'); expect(getRecentRoutes('me')).toEqual([]);
    localStorage.setItem('ticket_recent_me', '{broken'); expect(getRecentRoutes('me')).toEqual([]);
  });
  it('offers quick dates without doubles', () => {
    expect(quickDates('2027-01-10')).toEqual([['Today', '2027-01-10'], ['Tomorrow', '2027-01-11'], ['Saturday', '2027-01-16'], ['In a week', '2027-01-17']]);
    expect(quickDates('2027-01-08').map(([n]) => n)).toEqual(['Today', 'Tomorrow', 'In a week']);
    expect(quickDates('2027-01-09')).toEqual([['Today', '2027-01-09'], ['Tomorrow', '2027-01-10'], ['In a week', '2027-01-16']]);
  });
  it('says how long a price is valid and where help is', () => {
    expect(timeLeft('2027-01-10T06:20:00Z', now)).toBe('20 min left');
    expect(timeLeft('2027-01-10T11:20:00Z', now)).toBe('5 h 20 min left');
    expect(timeLeft('2027-01-14T07:00:00Z', now)).toBe('4 days left');
    expect(timeLeft('2027-01-10T05:00:00Z', now)).toBe('');
    expect(supportLink({ site: { whatsapp: '919000000000' } }, 'TRV-1').href).toBe('https://wa.me/919000000000?text=I%20need%20help%20with%20TRV-1');
    expect(supportLink({ email: 'a@b.test' }, 'TRV-1').href).toMatch(/^mailto:a@b\.test\?subject=/);
    expect(supportLink({}).href).toBe('/contact');
  });
});
