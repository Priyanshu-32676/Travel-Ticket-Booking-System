import { supabase } from '../lib/supabase';
import { withAcceptance } from './ridePolicyService';
import { rideRpc } from './rideRpc';
import { TWO_WHEELER_TYPES } from './rideVehicleService';

// RideMate petrol and toll shares. Separate from ticket payments (razorpayService).
export const rupees = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export async function getRidePaymentSettings() {
  if (!supabase) return { payments_enabled: false };
  const { data } = await supabase.from('ride_feature_flags').select('payments_enabled, car_paise_per_km, two_wheeler_paise_per_km, car_fee_percent, two_wheeler_fee_percent, transaction_fee_paise, payment_mode').eq('id', 1).maybeSingle();
  if (!data?.payments_enabled || data.payment_mode === 'live') return data ?? { payments_enabled: false };
  // Sandbox: only a tester can ask for a share. Everybody else reads that rides are free for now.
  const { data: tester } = await rideRpc('can_ask_ride_contribution');
  return { ...data, payments_enabled: tester === true, free_for_now: tester !== true };
}

// Same rule as the database, which has the final say: running cost divided by everyone in the vehicle.
export function maxContributionRupees({ settings, vehicleType, distanceMeters, occupants, seats }) {
  const rate = TWO_WHEELER_TYPES.includes(vehicleType) ? settings?.two_wheeler_paise_per_km : settings?.car_paise_per_km;
  if (!rate || !distanceMeters) return 0;
  return Math.floor(((distanceMeters / 1000) * rate) / (Number(occupants) + Number(seats)) / 100);
}

export async function getPayoutAccount() {
  if (!supabase) return null;
  const { data } = await supabase.from('ride_payout_accounts').select('account_name, upi_id').maybeSingle();
  return data ?? null;
}
export const savePayoutAccount = ({ name, upi }) => rideRpc('save_ride_payout_account', { p_name: name, p_upi: upi });
export const setRideContribution = (rideId, amountRupees) => rideRpc('set_ride_contribution', { p_ride_id: rideId, p_paise: Math.round(Number(amountRupees) * 100) });

// What a booking costs at most: share and platform fee per seat, transaction fee once per booking.
export const rideCostPaise = (cost, seats = 1) => (cost ? (cost.share_paise + cost.fee_paise) * seats + cost.transaction_paise : 0);

// { rideId: { share_paise, fee_paise, transaction_paise } } for rides that ask for a share. The first two are per
// seat for the whole route. Free rides are missing. null = could not be loaded.
export async function getRideContributions(rideIds) {
  if (!rideIds.length) return {};
  const { data } = await rideRpc('get_ride_contributions', { p_ride_ids: rideIds });
  return data;
}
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
  EMAIL_NOT_CONFIRMED: 'Please verify your email before paying.',
};

async function invoke(body) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await supabase.functions.invoke('ridemate_payment', { body });
  if (!error && data && !data.error) return { data, error: null, code: null };
  let code = data?.error;
  if (!code) code = (await error?.context?.json?.().catch(() => null))?.error;
  return { data: null, code, error: MESSAGES[code] || 'Something went wrong. If money was deducted, check the payment status before you pay again.' };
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
export async function payRideShare(bookingId) {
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
      name: 'YatraSetu RideMate', description: `${order.test ? 'TEST, no real money. ' : ''}Ride ${order.reference}: petrol and toll share with platform fee`,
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

// Reviewers only: the database checks the reviewer list on every call.
export async function getRideAdminPayments(state) {
  const { data, error } = await rideRpc('get_ride_admin_payments', { p_state: state || null });
  return { data: data ?? [], error };
}
// Opens the reviewer's own UPI app with everything filled in. The app itself moves no money.
export const upiPayLink = (p) => `upi://pay?${new URLSearchParams({ pa: p.payout_upi, pn: p.payout_name || p.driver || 'Driver', am: (p.payable_paise / 100).toFixed(2), cu: 'INR', tn: `RideMate ${p.booking_reference}` }).toString().replace(/\+/g, '%20')}`;
export const resolveRidePayment = (id, state, note) => rideRpc('resolve_ride_payment', { p_payment_id: id, p_state: state, p_note: note });
export const markRidePayoutDone = (p, utr) => rideRpc('mark_ride_payout_done', { p_payment_id: p.id, p_utr: utr, p_paise: p.payable_paise, p_upi: p.payout_upi });
export const setPlatformFee = (car, twoWheeler, transactionRupees, note) => rideRpc('set_ride_platform_fee', {
  p_car: car, p_two_wheeler: twoWheeler, p_transaction_paise: Math.round(transactionRupees * 100), p_note: note,
});
export const setPaymentMode = (mode, note) => rideRpc('set_ride_payment_mode', { p_mode: mode, p_note: note });
export const getPaymentTesters = () => rideRpc('get_ride_payment_testers');
export const setPaymentTester = (email, on) => rideRpc('set_ride_payment_tester', { p_email: email, p_on: on });
// Which Razorpay keys work: { test, live }, each 'ready' | 'missing' | 'refused'. Never the keys themselves.
export const getGatewayState = () => invoke({ action: 'status' });
export const setPaymentTiming = (timing, note) => rideRpc('set_ride_payment_timing', { p_timing: timing, p_note: note });
export const setContributionRates = (car, twoWheeler, note) => rideRpc('set_ride_contribution_rates', {
  p_car: Math.round(car * 100), p_two_wheeler: Math.round(twoWheeler * 100), p_note: note,
});
