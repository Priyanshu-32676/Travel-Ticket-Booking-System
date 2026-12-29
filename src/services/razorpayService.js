import { isSupabaseConfigured, supabase } from '../lib/supabase';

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
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error || data?.error || !data) throw new Error('Unable to complete the payment request. If money was deducted, check your booking before trying again.');
  return data;
}

export async function openRazorpayCheckout({ bookingId, quotationId, onResult, onDismiss }) {
  await loadCheckout();
  const order = await invoke('create_razorpay_order', { booking_id: bookingId, quotation_id: quotationId });
  const checkout = new window.Razorpay({
    key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
    name: 'YatraSetu Travels', description: 'Travel booking payment',
    handler: async (response) => {
      try {
        const result = await invoke('verify_razorpay_payment', response);
        onResult(result.status === 'payment_verified');
      } catch { onResult(false); }
    },
    modal: { ondismiss: onDismiss },
  });
  checkout.open();
}
