import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { COMPANY } from '../config/brand';

export const razorpayEnabled = import.meta.env.VITE_RAZORPAY_ENABLED === 'true';

let checkoutScript;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScript) {
    checkoutScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => window.Razorpay ? resolve() : reject(new Error('Checkout unavailable.'));
      script.onerror = () => reject(new Error('Unable to load Razorpay checkout.'));
      document.head.appendChild(script);
    }).catch((error) => { checkoutScript = null; throw error; });
  }
  return checkoutScript;
}

async function invoke(name, body) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Payment service is unavailable.');
  let { data, error } = await supabase.functions.invoke(name, { body });
  if (error?.context?.status === 401 && supabase.auth) {
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (!refreshError && refreshed?.session) {
      ({ data, error } = await supabase.functions.invoke(name, { body }));
    }
  }
  if (error || data?.error || !data) {
    let code = data?.error;
    if (error?.context?.json) {
      try { code = (await error.context.json())?.error; } catch { /* Use the fallback message. */ }
    }
    const message = code === 'PAYMENT_PROCESSING' || code === 'PAYMENT_ALREADY_EXISTS'
      ? 'A payment may already exist. Refresh payment status before trying again.'
      : code?.startsWith?.('COUPON_NOT_VALID') ? code.replace(/^COUPON_NOT_VALID:\s*/, '')
      : code === 'AMOUNT_BELOW_MINIMUM' || code?.includes('razorpay_orders_minimum_paise')
      ? 'Razorpay payments must be at least ₹1.'
      : code === 'AUTH_REQUIRED' || error?.context?.status === 401 ? 'Please sign in again to pay.'
        : code === 'EMAIL_NOT_CONFIRMED' ? 'Please verify your email before paying.'
        : code === 'FORBIDDEN_ROLE' ? 'This account cannot pay for bookings.'
        : code === 'ROLE_CHECK_FAILED' ? 'Unable to verify your account permissions. Please try again.'
        : 'Unable to complete the payment request. If money was deducted, check your booking before trying again.';
    const failure = new Error(message);
    failure.code = code;
    throw failure;
  }
  return data;
}

export function refreshRazorpayPayment(bookingId) {
  return invoke('verify_razorpay_payment', { booking_id: bookingId });
}

export async function openRazorpayCheckout({ bookingId, quotationId, onResult, onDismiss, onFailure, onVerifying }) {
  await loadCheckout();
  const order = await invoke('create_razorpay_order', { booking_id: bookingId, quotation_id: quotationId });
  let verifying = false;
  const checkout = new window.Razorpay({
    key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
    name: COMPANY, description: 'Travel booking payment',
    handler: async (response) => {
      if (verifying) return;
      verifying = true;
      onVerifying?.();
      try {
        const result = await invoke('verify_razorpay_payment', response);
        onResult(result.status === 'payment_verified');
      } catch (error) {
        if (error.code === 'INVALID_SIGNATURE') onResult(false, 'verification_failed');
        else onResult(false);
      }
    },
    modal: { ondismiss: () => { if (!verifying) onDismiss?.(); } },
  });
  checkout.on('payment.failed', (response) => {
    if (!verifying) onFailure?.(response?.error?.description || 'Payment was not completed.');
  });
  checkout.open();
}
