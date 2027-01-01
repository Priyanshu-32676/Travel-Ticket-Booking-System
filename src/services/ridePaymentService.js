import { supabase } from '../lib/supabase';
import { withAcceptance } from './ridePolicyService';
import { callFunction } from './rideDocumentService';
import { readableRideError, rideRpc } from './rideRpc';
import { BRAND } from '../config/brand';

// RideMate fuel shares. Separate from ticket payments (razorpayService).
export const rupees = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(paise || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export async function getRidePaymentSettings() {
  if (!supabase) return { payments_enabled: false };
  const { data } = await supabase.from('ride_feature_flags').select('payments_enabled, payment_mode').eq('id', 1).maybeSingle();
  if (!data?.payments_enabled || data.payment_mode === 'live') return data ?? { payments_enabled: false };
  // Sandbox: only a tester can ask for a share. Everybody else reads that rides are free for now.
  const { data: tester } = await rideRpc('can_ask_ride_contribution');
  return { ...data, payments_enabled: tester === true, free_for_now: tester !== true };
}

// The cost of the journey and the range for the share. The database calculates it, here and again on publishing.
export const previewRideFare = ({ vehicleId, distanceMeters, occupants, seats, states }) => rideRpc('preview_ride_fare', {
  p_vehicle_id: vehicleId, p_meters: Math.round(distanceMeters), p_occupants: Number(occupants), p_seats: Number(seats), p_states: states.filter(Boolean),
});
// What one seat costs when this many passengers travel, before the agreed maximum is applied.
export const shareWith = (fare, passengers) => Math.floor(fare.cost_paise / (fare.occupants + passengers) / 100) * 100;
// The fees on a share, rounded like in the database.
export function rideFees(share, { feePercent, transactionPaise, taxPercent = 0 }) {
  if (!share) return { platform: 0, fixed: 0, tax: 0, total: 0 };
  const platform = Math.round((share * feePercent) / 100);
  const tax = Math.round(((platform + transactionPaise) * taxPercent) / 100);
  return { platform, fixed: transactionPaise, tax, total: share + platform + transactionPaise + tax };
}

export async function getPayoutAccount() {
  if (!supabase) return null;
  const { data } = await supabase.from('ride_payout_accounts').select('account_name, upi_hint, shown_to_passengers_at').maybeSingle();
  return data ?? null;
}
// UPI IDs are stored sealed. Only this function seals them, and opens one for the reviewer who sends the money.
export const savePayoutAccount = ({ name, upi }) => callFunction('ridemate_private', { action: 'save_upi', name, upi }).then(({ data, error }) => ({ data, error: readableRideError(error) }));
export const showPayoutUpi = (id) => callFunction('ridemate_private', { action: 'show_upi', payment_id: id }).then(({ data, error }) => ({ data, error: readableRideError(error) }));
// Paying the driver directly ("direct"): the driver agrees that passengers see the UPI ID after a ride. They see it only on the page of that booking.
export const showUpiToPassengers = (on) => rideRpc('show_ride_upi_to_passengers', { p_on: on });
// { upi, name, paise, reference, test } for the two people of a completed booking. In the Sandbox there is no upi.
export const openShareUpi = (bookingId) => callFunction('ridemate_private', { action: 'share_upi', booking_id: bookingId }).then(({ data, error }) => ({ data, error: readableRideError(error) }));
export const markRideShareSent = (bookingId) => rideRpc('mark_ride_share_sent', { p_booking_id: bookingId });
export const answerRideShare = (bookingId, received) => rideRpc('answer_ride_share', { p_booking_id: bookingId, p_received: received });
export const setRideContribution = (rideId, amountRupees) => rideRpc('set_ride_contribution', { p_ride_id: rideId, p_paise: Math.round(Number(amountRupees) * 100) });

// What a booking costs at most: share and platform fee per seat, transaction fee once per booking, and the tax on the fees.
export const rideTaxPaise = (cost, seats = 1) => (cost ? Math.ceil(((cost.fee_paise * seats + cost.transaction_paise) * Number(cost.tax_percent || 0)) / 100) : 0);
export const rideFeesPaise = (cost, seats = 1) => (cost ? cost.fee_paise * seats + cost.transaction_paise + rideTaxPaise(cost, seats) : 0);
export const rideCostPaise = (cost, seats = 1) => (cost ? (cost.share_paise + cost.fee_paise) * seats + cost.transaction_paise + rideTaxPaise(cost, seats) : 0);

// { rideId: { share_paise, fee_paise, transaction_paise } } for rides that ask for a share. The first two are per
// seat for the whole route. Free rides are missing. null = could not be loaded.
export async function getRideContributions(rideIds) {
  if (!rideIds.length) return {};
  const { data } = await rideRpc('get_ride_contributions', { p_ride_ids: rideIds });
  return data;
}
// Everything this person owes and paid ('passenger') or gets back ('driver').
export async function getMyRidePayments(role) {
  const { data, error } = await rideRpc('get_my_ride_payments', { p_role: role });
  return { data: data ?? [], error };
}
export const getRideAccounts = (from, to, test = false) => rideRpc('get_ride_accounts', { p_from: from, p_to: to, p_test: test });
export const getRideBookingPayment = (bookingId) => rideRpc('get_ride_booking_payment', { p_booking_id: bookingId });

const MESSAGES = {
  ALREADY_PAID: 'This ride is already paid.',
  PAYMENT_PROCESSING: 'Your last payment is still being checked. Please do not pay again yet.',
  PAYMENT_VERIFICATION_PENDING: 'Your payment is still being checked. Please do not pay again yet.',
  INVALID_STATUS: 'This booking cannot be paid now.',
  FEATURE_DISABLED: 'Payments are not open right now.',
  GATEWAY_NOT_CONFIGURED: 'Payments are not set up yet.',
  AUTH_REQUIRED: 'Please sign in again.',
  TEST_RIDE: 'This is a payment test. Only testers can use it.',
  DISPUTED: 'We are checking this booking. You can pay when that is decided.',
  EMAIL_NOT_CONFIRMED: 'Please verify your email before paying.',
};

async function invoke(body) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await supabase.functions.invoke('ridemate_payment', { body });
  if (!error && data && !data.error) return { data, error: null, code: null };
  let code = data?.error;
  if (!code) code = (await error?.context?.json?.().catch(() => null))?.error;
  return { data: null, code, error: MESSAGES[code] || (code?.startsWith?.('COUPON_NOT_VALID') && code.replace(/^COUPON_NOT_VALID:\s*/, '')) || 'Something went wrong. If money was deducted, check the payment status before you pay again.' };
}

export const checkRidePayment = (bookingId) => invoke({ action: 'verify', id: bookingId });
export const syncRideRefund = (paymentId) => invoke({ action: 'sync_refund', id: paymentId });

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => (window.Razorpay ? resolve() : reject(new Error()));
    script.onerror = () => { script.remove(); reject(new Error()); };
    document.head.appendChild(script);
  });
}

// Opens Razorpay's own checkout (UPI QR, UPI apps, cards). Resolves with
// { status: 'paid' | 'pending' | 'closed' } or { error }.
export async function payRideShare(bookingId, feeOnly = false) {
  const agreed = await withAcceptance('payment', bookingId, () => ({ error: null }));
  if (agreed.error) return { error: agreed.error };
  try { await loadCheckout(); } catch { return { error: 'Razorpay could not be opened. Check your connection and try again.' }; }
  const { data: order, error, code } = await invoke({ action: 'create', id: bookingId });
  if (code === 'ALREADY_PAID') return { status: 'paid' };
  if (code === 'PAYMENT_PROCESSING') return { status: 'pending' };
  if (error) return { error };
  return new Promise((resolve) => {
    let answered = false;
    new window.Razorpay({
      key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
      name: `${BRAND} RideMate`, description: `${order.test ? 'TEST, no real money. ' : ''}Ride ${order.reference}: ${feeOnly ? 'platform fee' : 'fuel share with platform fee'}`,
      handler: async ({ razorpay_payment_id, razorpay_signature }) => {
        answered = true;
        const { data } = await invoke({ action: 'verify', id: bookingId, razorpay_payment_id, razorpay_signature });
        // The money may have moved even if this check failed, so never report "not paid" here.
        resolve({ status: data?.status === 'paid' ? 'paid' : 'pending' });
      },
      modal: { ondismiss: () => { if (!answered) resolve({ status: 'closed' }); } },
    }).open();
  });
}

export const OPEN_PAYMENT = ['unpaid', 'creating', 'ready'];
const back = (r) => ['refund_due', 'refunded'].includes(r.state);
// Paid directly: nobody confirmed the share yet. A no-show owes the driver nothing.
const directOpen = (r) => r.timing === 'direct' && (['due', 'sent'].includes(r.share_state) || (!r.share_state && [...OPEN_PAYMENT, 'paid'].includes(r.state)));
export const countsForDriver = (r) => !back(r) && (r.timing !== 'direct' || r.share_state === 'received' || directOpen(r));
export const sumOf = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
// What comes back to a driver, without tests. The part a passenger still owes is not certain until they pay.
export const driverTotals = (rows) => [
  ['Waiting for the passenger', sumOf(rows.filter((r) => (r.timing === 'direct' ? directOpen(r) : OPEN_PAYMENT.includes(r.state))), 'share_paise')],
  ['On its way to you', sumOf(rows.filter((r) => r.timing !== 'direct' && ['payout_due', 'paid'].includes(r.state)), 'share_paise')],
  ['Sent to you', sumOf(rows, 'payout_paise')],
];

// Reviewers only: the database checks the reviewer list on every call.
// Filters: { state, from, to, search }. An empty state means everything that waits for a decision or a transfer.
const settlementArgs = ({ state, from, to, search }) => ({ p_state: state || null, p_from: from || null, p_to: to || null, p_search: search || null });
export const getRideSettlements = (filters, offset = 0) => rideRpc('get_ride_settlements', { ...settlementArgs(filters), p_offset: offset });
export const exportRideSettlements = (filters) => rideRpc('export_ride_settlements', settlementArgs(filters));
export const returnRidePayout = (id, reason) => rideRpc('return_ride_payout', { p_payment_id: id, p_reason: reason });
// Opens the reviewer's own UPI app with everything filled in. The app itself moves no money.
const upiLink = (upi, name, paise, reference) => `upi://pay?${new URLSearchParams({ pa: upi, pn: name, am: (paise / 100).toFixed(2), cu: 'INR', tn: `RideMate ${reference}` }).toString().replace(/\+/g, '%20')}`;
export const upiPayLink = (p, upi) => upiLink(upi, p.payout_name || p.driver || 'Driver', p.payable_paise, p.booking_reference);
// The same for a passenger who pays the driver, as a link and in the QR code. The amount is the one both agreed to.
export const shareUpiLink = (a) => upiLink(a.upi, a.name, a.paise, a.reference);
export const resolveRidePayment = (id, state, note) => rideRpc('resolve_ride_payment', { p_payment_id: id, p_state: state, p_note: note });
// ref stands for the UPI ID that was opened: if the driver changed it meanwhile, the database refuses.
export const markRidePayoutDone = (p, utr, ref) => rideRpc('mark_ride_payout_done', { p_payment_id: p.id, p_utr: utr, p_paise: p.payable_paise, p_upi: ref });
export const setPlatformFee = ({ car, bike, scooty, transaction, tax, note }) => rideRpc('set_ride_platform_fee', {
  p_car: Number(car), p_two_wheeler: Number(bike), p_scooter: Number(scooty), p_transaction_paise: Math.round(Number(transaction) * 100), p_tax: Number(tax), p_note: note,
});
// Prices in rupees; an empty field takes the price away again.
export const setFuelPrices = (prices, note) => rideRpc('set_ride_fuel_prices', { p_prices: Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v === '' ? null : Math.round(Number(v) * 100)])), p_note: note });
export const setFareRules = (limits, below, above, note) => rideRpc('set_ride_fare_rules', { p_limits: limits, p_below: Number(below), p_above: Number(above), p_note: note });
export const setPaymentMode = (mode, note) => rideRpc('set_ride_payment_mode', { p_mode: mode, p_note: note });
export const getPaymentTesters = () => rideRpc('get_ride_payment_testers');
export const setPaymentTester = (email, on) => rideRpc('set_ride_payment_tester', { p_email: email, p_on: on });
// Which Razorpay keys work: { test, live }, each 'ready' | 'missing' | 'refused'. Never the keys themselves.
export const getGatewayState = () => invoke({ action: 'status' });
export const setPaymentTiming = (timing, note) => rideRpc('set_ride_payment_timing', { p_timing: timing, p_note: note });
export const setContributionRates = (car, twoWheeler, note) => rideRpc('set_ride_contribution_rates', {
  p_car: Math.round(car * 100), p_two_wheeler: Math.round(twoWheeler * 100), p_note: note,
});
