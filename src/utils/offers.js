import { rupees } from '../services/ridePaymentService';

export const SERVICE_NAMES = { Train: 'Train', Flight: 'Flight', RideMate: 'RideMate' };
export const AUDIENCES = { all: 'Everyone', first_booking: 'First booking only', new: 'New customers (first 30 days)', existing: 'Customers who booked before', student: 'Verified students', selected: 'Selected people' };
export const THEMES = { new_year: 'New Year', holi: 'Holi', diwali: 'Diwali', independence: 'Independence Day', student: 'Student travel', weekend: 'Weekend', summer: 'Summer travel', custom: 'Custom' };

export const isPercent = (o) => o.kind === 'percent';
export const offerValue = (o) => (isPercent(o) ? `${Number(o.percent)}%` : rupees(o.value_paise));
// What is made cheaper is part of the headline, so nobody expects the ticket itself to cost less.
export const offerTitle = (o) => `${offerValue(o)} off ${o.of_total || o.funding === 'budget' ? 'the total price' : o.services.length === 1 && o.services[0] === 'RideMate' ? 'the platform fee' : 'the service fee'}`;
export const offerDay = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
export function offerTerms(o) {
  return [
    `For ${o.services.map((s) => SERVICE_NAMES[s] ?? s).join(', ')}`,
    o.of_total && o.services.includes('RideMate') ? 'On RideMate it lowers the platform fee only' : null,
    o.max_discount_paise ? `Up to ${rupees(o.max_discount_paise)}` : null,
    o.min_amount_paise ? `From ${rupees(o.min_amount_paise)}` : null,
    o.route_from || o.route_to ? `Route: ${o.route_from || 'any place'} to ${o.route_to || 'any place'}` : null,
    o.audience !== 'all' ? AUDIENCES[o.audience] : null,
    o.each > 1 ? `${o.each} times for each customer` : 'Once for each customer',
  ].filter(Boolean);
}

// Times in the admin forms are Indian time, whatever the computer is set to.
export const toIndiaInput = (t) => (t ? new Date(new Date(t).getTime() + 330 * 60000).toISOString().slice(0, 16) : '');
export const fromIndiaInput = (v) => (v ? `${v}:00+05:30` : null);
export const campaignPicture = (path) => (path ? `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/campaign-images/${path}` : null);
