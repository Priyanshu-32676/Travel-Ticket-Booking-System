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
  // The list of trips asks for each booking with its prices, payments and tickets inside.
  mine.bookings = mine.bookings.map((b) => ({ ...b, quotations: quotes.filter((q) => q.booking_id === b.id), payments: payments.filter((p) => p.booking_id === b.id), tickets: [] }));
  mine.saved_passengers = [{ id: 's-1', full_name: 'Sample Friend', age: 31, gender: 'male', passenger_type: 'adult', berth_preference: 'Lower', saved_at: at(-24 * 400) }];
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

// Coupons and campaigns for the offers screens. Made up as well.
const offer = (o) => ({ code: 'SAVE100', name: 'Welcome offer', terms: null, kind: 'fixed', value_paise: 10000, percent: null, max_discount_paise: null, min_amount_paise: 0, ends_at: at(24 * 20), audience: 'all', services: ['Train', 'Flight'], route_from: null, route_to: null, of_total: false, automatic: false, each: 1, ...o });
export const OFFERS = [offer({}), offer({ code: 'RIDE50', name: 'Weekend rides', kind: 'percent', value_paise: null, percent: 50, services: ['RideMate'], each: 3 }), offer({ code: 'STUDENT', name: 'For verified students', value_paise: 7500, audience: 'student', min_amount_paise: 100000, terms: 'Your student ID must be checked in RideMate first.', problem: 'This coupon is for verified students' })];
export const CAMPAIGN = { id: 'c-1', theme: 'new_year', title: 'New Year. New Journeys.', subtitle: 'Start 2027 with smarter travel.', image_wide: null, image_phone: null, button: 'See offers', link: '/offers', services: ['Train', 'Flight', 'RideMate'], ends_at: at(24 * 20), code: 'SAVE100' };
export const SITE = { announcement: 'Our office is closed on 26 January. Bookings go on as usual.', whatsapp: '919000000000', hours: 'Monday to Saturday, 9 am to 8 pm', instagram: 'https://www.instagram.com/example' };
export function withOffers(data, { site = SITE } = {}) {
  const quote = data.tables.quotations[0];
  let applied = [], deletion = null;
  const price = () => { quote.discount = applied.reduce((n, a) => n + a.discount_paise / 100, 0); quote.total_amount = quote.amount + quote.service_charge - quote.discount; };
  const coupon = (o) => ({ id: `k-${o.code}`, starts_at: at(-48), max_uses: 200, max_uses_each: 1, funding: 'fee', budget_paise: null, is_public: true, is_automatic: false, can_combine: false, is_active: true, used: 14, held: 2, given_paise: 140000, reserved_paise: 20000, back: 1, people: null, ...o });
  let coupons = [coupon(OFFERS[0]), coupon({ ...OFFERS[1], used: 6, held: 0, given_paise: 9000, reserved_paise: 0 }), coupon({ ...OFFERS[2], is_active: false, used: 0, held: 0, given_paise: 0, reserved_paise: 0 })];
  const campaigns = [{ ...CAMPAIGN, starts_at: at(-10), priority: 10, is_active: true, coupon_id: 'k-SAVE100' }, { ...CAMPAIGN, id: 'c-2', theme: 'holi', title: 'Colours of Holi', subtitle: 'Go home for the festival.', code: null, coupon_id: null, starts_at: at(24 * 50), ends_at: at(24 * 60), priority: 0, is_active: false }];
  const info = data.rpc.get_public_agency_info;
  Object.assign(data.rpc, {
    get_public_agency_info: { ...info, site, campaigns: [CAMPAIGN] },
    get_offers: OFFERS,
    get_booking_offers: () => ({ open: true, why: null, total_paise: 565000, fee_paise: 25000, offers: applied.length ? [] : [{ ...OFFERS[0], discount_paise: 10000 }], applied }),
    apply_coupon: (b) => { if (b.p_code !== 'SAVE100') return { ok: false, error: 'This code does not exist' }; applied = [{ code: 'SAVE100', name: 'Welcome offer', discount_paise: 10000, automatic: false, state: 'held', ended: false }]; price(); return { ok: true, code: 'SAVE100', discount_paise: 10000 }; },
    remove_coupon: () => { applied = []; price(); return { ok: true }; },
    get_my_account_deletion: () => deletion,
    request_account_deletion: () => { deletion = { id: 'd-1', reference: 'DEL-0A1B2C3D', status: 'open', created_at: new Date().toISOString(), blocks: ['trip'], reason: null, note: null }; return deletion; },
    withdraw_account_deletion: () => { deletion = { ...deletion, status: 'withdrawn' }; return deletion; },
    get_account_deletions: () => ({ super: true, rows: [
      { id: 'd-1', reference: 'DEL-0A1B2C3D', status: 'open', created_at: '2027-01-01T06:00:00Z', name: 'Rahul Sample', email: 'rahul@example.com', bookings: 2, ridemate: true, blocks: [], reason: 'I travel less now' },
      { id: 'd-2', reference: 'DEL-7F3E9A10', status: 'open', created_at: '2026-12-30T06:00:00Z', name: 'Meera Sample', email: 'meera@example.com', bookings: 1, ridemate: false, blocks: ['trip', 'refund'] },
      { id: 'd-3', reference: 'DEL-55C0B1D2', status: 'done', created_at: '2026-12-10T06:00:00Z', name: 'Deleted customer', email: null, bookings: 3, ridemate: false, blocks: [], closed_at: '2026-12-18T06:00:00Z', closed_by: 'Boss Sample' }] }),
    get_coupons: () => ({ can_change: true, coupons }),
    save_coupon: (b) => { coupons = [coupon({ ...b.p, id: 'k-new', used: 0, held: 0, given_paise: 0, reserved_paise: 0 }), ...coupons]; return { id: 'k-new', unknown: [] }; },
    set_coupon_active: (b) => { coupons = coupons.map((c) => (c.id === b.p_id ? { ...c, is_active: b.p_on } : c)); return { id: b.p_id, is_active: b.p_on }; },
    get_promotion_report: { coupons: 3, active: 2, paid_bookings: 20, waiting: 2, given_back: 1, discount_paise: 149000, from_budget_paise: 0, fees_after_paise: 351000, budget_paise: 0, budget_left_paise: 0, services: { Train: { paid: 9, discount_paise: 90000 }, Flight: { paid: 5, discount_paise: 50000 }, RideMate: { paid: 6, discount_paise: 9000 } } },
    get_campaigns: () => ({ can_change: true, site, campaigns, coupons: [{ id: 'k-SAVE100', code: 'SAVE100', name: 'Welcome offer' }] }),
    save_campaign: { id: 'c-1' }, save_site_settings: (b) => b.p,
  });
  return data;
}
