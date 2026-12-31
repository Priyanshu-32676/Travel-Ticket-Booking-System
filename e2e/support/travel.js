import { ME, adminSample, sample } from './ridemate.js';

// Sample bookings for the train, flight and bus screens. Made up; nothing here comes from the real database.
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const at = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
export const FLIGHT = { cabin: 'economy', time: 'morning', stops: 'nonstop', baggage: 'checked', flexible_days: 0, airline: 'IndiGo' };
export const OFFER = { airline: 'IndiGo', flight_number: '6E 204', departs_at: `${day(12)}T06:05`, arrives_at: `${day(12)}T08:20`, cabin: 'economy', stops: 'Non-stop', baggage: '15 kg checked, 7 kg cabin', return_flight: '', cancellation: 'Airline fee applies up to 2 hours before departure.' };

export const flightBooking = (o = {}) => ({
  id: 'bk-1', booking_reference: 'TRV-20270112-F1A2B3', customer_id: ME, travel_type: 'Flight', booking_type: null, train_number_or_name: null, train_class: null, boarding_station: null,
  flight: FLIGHT, source: 'Hyderabad', destination: 'Delhi', journey_date: day(12), return_date: null, passenger_count: 1, special_requirements: null, status: 'quotation_sent',
  assigned_admin_id: null, created_at: at(-30), updated_at: at(-5), ...o,
});
const trainBooking = { ...flightBooking(), id: 'bk-2', booking_reference: 'TRV-20270110-T9C8D7', travel_type: 'Train', booking_type: 'normal', train_number_or_name: '12727 Godavari Express', train_class: '3A', boarding_station: 'BZA', flight: null, source: 'Vijayawada', destination: 'Visakhapatnam', journey_date: day(5), status: 'confirmed', passenger_count: 2 };
export const quotation = (o = {}) => ({ id: 'q-1', booking_id: 'bk-1', amount: 5400, service_charge: 250, total_amount: 5650, currency: 'INR', notes: null, offer: OFFER, status: 'sent', valid_until: at(20), accepted_at: null, created_at: at(-5), ...o });

const tables = (booking, quotes) => ({
  bookings: [booking, trainBooking], quotations: quotes, profiles: [{ id: ME, full_name: 'Sample Traveller', phone: '+91 90000 00000' }],
  passengers: [{ id: 'p-1', full_name: 'Sample Traveller', age: 24, gender: 'female', passenger_type: 'adult', berth_preference: null }],
  booking_status_history: [{ id: 'h-1', old_status: null, new_status: 'request_submitted', remarks: 'Booking request submitted', created_at: at(-30) }, { id: 'h-2', old_status: 'under_review', new_status: 'quotation_sent', remarks: 'Quotation sent', created_at: at(-5) }],
  payments: [], tickets: [], notifications: [], agency_settings: [{ id: 'a-1', agency_name: 'YatraSetu Travels', phone: '+91 90000 00000', email: 'help@example.com', address: 'Vijayawada' }], user_roles: undefined,
});
const travel = (base, { bus = false, booking = flightBooking(), quotes = [quotation()], payments = [] } = {}) => {
  const data = base();
  const { user_roles: _role, ...mine } = tables(booking, quotes);
  mine.payments = payments;
  let waiting = false;
  data.tables = { ...data.tables, ...mine };
  Object.assign(data.rpc, {
    get_public_agency_info: { agency_name: 'YatraSetu Travels', phone: '+91 90000 00000', email: 'help@example.com', address: 'Vijayawada', bus_enabled: bus },
    bus_waitlist: (b) => { if (typeof b.p_on === 'boolean') waiting = b.p_on; return waiting; },
    get_service_settings: { bus_enabled: bus, bus_waiting: 4, can_change: true },
    set_bus_bookings: (b) => ({ bus_enabled: b.p_on, told: 4 }),
    create_booking: { booking_id: 'bk-9', booking_reference: 'TRV-SAMPLE' },
  });
  return data;
};
export const payment = (o = {}) => ({ id: 'pay-1', quotation_id: 'q-1', booking_id: 'bk-1', amount: 5650, currency: 'INR', utr_number: 'pay_SAMPLE1', gateway_provider: 'razorpay', status: 'verified', rejection_reason: null, verified_at: at(-1), created_at: at(-1), gateway_method: 'upi', gateway_paid_at: at(-1), gateway_refund_state: null, gateway_refund_last_state: null, gateway_refunded_paise: 0, payment_receipts: [{ id: 'r-1', receipt_number: 'YS-2027-0001', generation_state: 'ready', generated_at: at(-1) }], ...o });
export const travelSample = (o) => travel(sample, { ...o });
export const travelAdmin = (o) => ({ ...travel(adminSample, { ...o }), role: 'admin' });
