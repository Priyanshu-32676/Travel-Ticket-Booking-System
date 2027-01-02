import { supabase } from '../lib/supabase';
import { getBookingStatusMeta } from '../utils/formatters';
import { toFriendlyError } from '../utils/errorMessages';
import { getTodayIST } from '../utils/istDate';
import { BOOKING_STATUS, RIDE_STATUS, istDate, isTwoWheeler } from '../utils/rideFormat';
import { getMyRideBookings } from './rideBookingService';
import { isRideMateEnabled } from './rideFeatureFlag';
import { getMyRidePayments } from './ridePaymentService';
import { getMyRides } from './rideService';

// Every journey of the customer in one shape: tickets of the agency and shared rides.
// stage: open (somebody has to do something), upcoming, completed, cancelled, refund (money is on its way back)
const TONE = { amber: 'warning', green: 'success', blue: 'info', red: 'danger', grey: 'neutral' };
const NOT_PAID = ['unpaid', 'creating', 'ready'];

export function ticketTrip(b, today = getTodayIST(), now = Date.now()) {
  const quote = (b.quotations ?? []).filter((q) => q.status !== 'draft').sort((x, y) => (x.created_at < y.created_at ? 1 : -1))[0];
  const paid = (b.payments ?? []).find((p) => p.status === 'verified');
  const ticket = [...(b.tickets ?? [])].sort((x, y) => (x.uploaded_at < y.uploaded_at ? 1 : -1))[0];
  const inTime = !quote?.valid_until || new Date(quote.valid_until) > now;
  const need = b.status === 'quotation_sent' && inTime ? 'quotation' : ['payment_pending', 'payment_rejected'].includes(b.status) && inTime ? 'pay' : null;
  const stage = b.status === 'refund_processing' || paid?.gateway_refund_state === 'processing' ? 'refund' : ['cancelled', 'refunded'].includes(b.status) ? 'cancelled'
    : b.status === 'confirmed' ? (b.journey_date >= today ? 'upcoming' : 'completed') : 'open';
  const receipt = (paid?.payment_receipts ?? []).find((r) => r.receipt_number && r.generation_state === 'ready');
  return {
    id: b.id, kind: b.travel_type, service: b.travel_type.toLowerCase(), reference: b.booking_reference, from: b.source, to: b.destination, date: b.journey_date, createdAt: b.created_at,
    people: b.passenger_count, stage, need, status: getBookingStatusMeta(b.status), amount: paid?.amount ?? (quote && quote.status !== 'expired' ? quote.total_amount : null), currency: quote?.currency ?? 'INR', paid: Boolean(paid),
    validUntil: need === 'quotation' ? quote.valid_until : null, ticketId: ticket?.id ?? null, pnr: ticket?.ticket_number ?? null, receiptId: receipt?.id ?? null, link: `/customer/bookings/${b.id}`,
  };
}
export function rideTrip(b, pay) {
  const due = pay && !pay.test && !pay.disputed && ((NOT_PAID.includes(pay.state) && pay.enabled) || pay.share_state === 'due'); // also a share that goes straight to the driver
  const live = ['CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(b.status);
  const s = BOOKING_STATUS[b.status] ?? { label: b.status, tone: 'grey' };
  return {
    id: b.id, kind: 'RideMate', service: isTwoWheeler(b.vehicle_type) ? 'bike' : 'car', reference: b.booking_reference, from: b.pickup_name, to: b.drop_name, date: istDate(b.departure_at), at: b.departure_at, createdAt: b.created_at,
    people: b.seats, stage: pay?.state === 'refund_due' ? 'refund' : live ? 'upcoming' : b.status === 'REQUESTED' ? 'open' : b.status === 'COMPLETED' ? 'completed' : 'cancelled',
    need: due ? 'pay' : null, live: ['DRIVER_ARRIVED', 'IN_PROGRESS'].includes(b.status), status: { label: s.label, variant: TONE[s.tone] }, amount: pay && !pay.test ? pay.amount_paise / 100 : null, currency: 'INR', paid: Boolean(pay && !NOT_PAID.includes(pay.state)),
    validUntil: null, ticketId: null, pnr: null, receiptId: null, link: `/customer/ridemate/bookings/${b.id}`, track: `/customer/ridemate/trip/${b.id}`,
  };
}
// A ride the member drives. asking: how many people wait for an answer.
export function offeredTrip(r, asking = 0) {
  const s = RIDE_STATUS[r.status] ?? { label: r.status, tone: 'grey' };
  const open = ['PUBLISHED', 'FULL', 'IN_PROGRESS'].includes(r.status);
  return {
    id: r.id, kind: 'Offered', service: 'car', reference: r.ride_reference, from: r.pickup_name, to: r.destination_name, date: istDate(r.departure_at), at: r.departure_at, createdAt: r.created_at, people: r.reserved_seats, seats: `${r.reserved_seats} of ${r.seats_offered}`,
    stage: open ? 'upcoming' : r.status === 'DRAFT' ? 'open' : r.status === 'COMPLETED' ? 'completed' : 'cancelled', need: open && asking ? 'answer' : null, live: r.status === 'IN_PROGRESS', status: { label: s.label, variant: TONE[s.tone] },
    amount: null, currency: 'INR', paid: false, validUntil: null, ticketId: null, pnr: null, receiptId: null, link: `/customer/ridemate/rides?tab=${open && asking ? 'requests' : open || r.status === 'DRAFT' ? 'offered' : 'history'}`, track: '/customer/ridemate/drive',
  };
}

// The four lists of My trips. Active: on the road, or somebody has to do something. A refund belongs to what was cancelled.
export const TRIP_GROUPS = [['upcoming', 'Upcoming'], ['active', 'Active'], ['completed', 'Completed'], ['cancelled', 'Cancelled']];
export const TRIP_KINDS = [['all', 'All'], ['Train', 'Train'], ['Flight', 'Flight'], ['Bus', 'Bus'], ['RideMate', 'Booked rides'], ['Offered', 'Offered rides']];
export const groupOf = (t) => (t.live || t.need || t.stage === 'open' ? 'active' : t.stage === 'refund' ? 'cancelled' : t.stage);
export function filterTrips(trips, { kind = 'all', group = 'all', search = '' }) {
  const words = search.trim().toLowerCase();
  const list = trips.filter((t) => (kind === 'all' || t.kind === kind) && (group === 'all' || groupOf(t) === group) && (!words || `${t.reference} ${t.from} ${t.to} ${t.pnr ?? ''}`.toLowerCase().includes(words)));
  // The next journey first, on the road before everything else; what is over from the latest.
  const day = (t) => t.at ?? t.date;
  return list.sort((a, b) => (['upcoming', 'active'].includes(group) ? Number(Boolean(b.live)) - Number(Boolean(a.live)) || day(a).localeCompare(day(b)) : day(b).localeCompare(day(a))));
}

const FIELDS = 'id, booking_reference, travel_type, source, destination, journey_date, passenger_count, status, created_at, quotations(total_amount, currency, status, valid_until, created_at), payments(amount, status, gateway_refund_state, payment_receipts(id, receipt_number, generation_state)), tickets(id, ticket_number, uploaded_at)';
export async function getMyTrips() {
  if (!supabase) return { data: null, error: 'Service configuration is not ready yet. Please try again later.' };
  try {
    const rides = isRideMateEnabled();
    const [tickets, booked, paid, offered, asked] = await Promise.all([
      supabase.from('bookings').select(FIELDS).order('created_at', { ascending: false }).limit(300),
      rides ? getMyRideBookings('passenger') : { data: [] }, rides ? getMyRidePayments('passenger') : { data: [] },
      rides ? getMyRides() : { data: [] }, rides ? getMyRideBookings('driver') : { data: [] },
    ]);
    if (tickets.error) return { data: null, error: toFriendlyError(tickets.error) };
    const pay = new Map((paid.data ?? []).map((p) => [p.booking_id, p]));
    return { data: { trips: [...(tickets.data ?? []).map((b) => ticketTrip(b)), ...(booked.data ?? []).map((b) => rideTrip(b, pay.get(b.id))),
      ...(offered.data ?? []).map((r) => offeredTrip(r, (asked.data ?? []).filter((b) => b.ride_id === r.id && b.status === 'REQUESTED').length))], ridesMissing: Boolean(booked.error || offered.error) }, error: null };
  } catch (err) { return { data: null, error: toFriendlyError(err) }; }
}
