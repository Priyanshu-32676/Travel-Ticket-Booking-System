// RideMate contributions. Uses the same Razorpay account as ticket bookings, but its own
// table (ride_payments), so neither module can change the other's payments.
import { clients, razorpay } from './razorpay.ts';

export type RidePayment = { id: string; amount_paise: number; currency: string; state: string; gateway_order_id: string | null };

const ORDER_RE = /^order_[A-Za-z0-9]+$/;
const PAYMENT_RE = /^pay_[A-Za-z0-9]+$/;
const adminClient = () => clients(new Request('https://localhost')).admin;

export async function saveRideOrder(paymentId: string, orderId: string) {
  const { data, error } = await adminClient().from('ride_payments')
    .update({ gateway_order_id: orderId, state: 'ready', updated_at: new Date().toISOString() })
    .eq('id', paymentId).eq('state', 'creating').select('id');
  if (error || data?.length !== 1) throw new Error('ORDER_SAVE_FAILED');
}

export async function createRideOrder(payment: RidePayment) {
  const order = await razorpay('orders', {
    amount: payment.amount_paise, currency: payment.currency, receipt: payment.id, partial_payment: false, notes: { module: 'ridemate' },
  });
  if (!ORDER_RE.test(order.id || '') || order.amount !== payment.amount_paise || order.currency !== payment.currency) {
    throw new Error('INVALID_GATEWAY_RESPONSE');
  }
  await saveRideOrder(payment.id, order.id);
  return order.id as string;
}

// Creating an order may time out after Razorpay accepted it. Find it by our receipt instead of creating a second one.
export async function recoverRideOrder(payment: RidePayment) {
  const found = await razorpay(`orders?receipt=${encodeURIComponent(payment.id)}&count=100`);
  if (!Array.isArray(found.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  const matches = found.items.filter((o: Record<string, unknown>) =>
    o.receipt === payment.id && o.amount === payment.amount_paise && o.currency === payment.currency && ORDER_RE.test(String(o.id)));
  if (matches.length !== 1) return null;
  await saveRideOrder(payment.id, matches[0].id);
  return matches[0].id as string;
}

export async function isRideOrder(orderId: unknown) {
  if (typeof orderId !== 'string' || !ORDER_RE.test(orderId)) return false;
  const { data, error } = await adminClient().from('ride_payments').select('id').eq('gateway_order_id', orderId).maybeSingle();
  if (error) throw new Error('ORDER_LOOKUP_FAILED');
  return Boolean(data);
}

// Always re-reads the payment from Razorpay: nothing the browser or webhook body says is trusted.
export async function recordRidePayment(paymentId: string, orderId: string) {
  if (!PAYMENT_RE.test(paymentId)) throw new Error('INVALID_PAYMENT_ID');
  const payment = await razorpay(`payments/${paymentId}`);
  if (payment.id !== paymentId || payment.order_id !== orderId) throw new Error('PAYMENT_MISMATCH');
  if (!['captured', 'refunded'].includes(payment.status) || payment.captured !== true) return { status: 'pending' };
  const { error } = await adminClient().rpc('record_ride_payment', {
    p_order_id: orderId, p_payment_id: paymentId, p_amount_paise: payment.amount, p_currency: payment.currency,
    p_method: payment.method || null,
    p_paid_at: new Date(Number.isFinite(payment.created_at) ? payment.created_at * 1000 : Date.now()).toISOString(),
  });
  if (error) throw new Error('PAYMENT_RECORD_FAILED');
  if (payment.amount_refunded > 0) await syncRideRefunds(paymentId);
  return { status: 'paid' };
}

export async function syncRideRefunds(paymentId: string) {
  if (!PAYMENT_RE.test(paymentId)) throw new Error('INVALID_PAYMENT_ID');
  const refunds = await razorpay(`payments/${paymentId}/refunds?count=100`);
  if (!Array.isArray(refunds.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  const total = refunds.items.filter((r: { status: string }) => r.status === 'processed')
    .reduce((sum: number, r: { amount: number }) => sum + r.amount, 0);
  if (total > 0) {
    const { error } = await adminClient().rpc('record_ride_refund', { p_payment_id: paymentId, p_refunded_paise: total });
    if (error) throw new Error('REFUND_RECORD_FAILED');
  }
  return total;
}

// Catches a payment whose browser callback was lost.
export async function reconcileRideOrder(orderId: string) {
  const result = await razorpay(`orders/${orderId}/payments`);
  if (!Array.isArray(result.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  const mine = result.items.filter((p: { order_id: string }) => p.order_id === orderId);
  const captured = mine.find((p: { status: string }) => ['captured', 'refunded'].includes(p.status));
  if (captured) return await recordRidePayment(captured.id, orderId);
  return { status: mine.some((p: { status: string }) => p.status === 'authorized') ? 'pending' : 'unpaid' };
}
