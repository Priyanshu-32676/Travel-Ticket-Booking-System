// RideMate contributions. Uses the same Razorpay account as ticket bookings, but its own
// table (ride_payments), so neither module can change the other's payments.
import { clients } from './razorpay.ts';

export type RideMode = 'test' | 'live';
export type RidePayment = { id: string; amount_paise: number; currency: string; state: string; gateway_order_id: string | null; mode: RideMode };

// The names of all Razorpay secrets, never their values.
export const razorpaySecretNames = () => Object.keys(Deno.env.toObject()).filter((name) => /RAZORPAY|RZP/i.test(name)).sort();

// Live payments use the keys that ticket bookings use. Sandbox uses its own pair of Razorpay test keys, or any other
// saved pair (…ID and …SECRET) that holds test keys. A test key can never take a live payment, nor the other way round.
export function rideKeys(mode: RideMode) {
  const pairs = [['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET']];
  if (mode === 'test') {
    pairs.unshift(['RIDEMATE_RAZORPAY_TEST_KEY_ID', 'RIDEMATE_RAZORPAY_TEST_KEY_SECRET']);
    for (const name of razorpaySecretNames()) if (/ID$/i.test(name)) pairs.push([name, name.replace(/ID$/, 'SECRET').replace(/id$/, 'secret')]);
  }
  for (const [id, secret] of pairs.map((p) => p.map((name) => Deno.env.get(name)?.trim()))) {
    if (secret && id?.startsWith(`rzp_${mode}_`)) return { key: id, secret };
  }
  throw new Error('GATEWAY_NOT_CONFIGURED');
}

export async function rideRazorpay(mode: RideMode, path: string, body?: unknown) {
  const { key, secret } = rideKeys(mode);
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('GATEWAY_REQUEST_FAILED');
  return await res.json();
}

// Do the keys of this mode work? Reads one order, creates nothing.
export async function rideGatewayState(mode: RideMode) {
  try { rideKeys(mode); } catch { return 'missing'; }
  try { return Array.isArray((await rideRazorpay(mode, 'orders?count=1')).items) ? 'ready' : 'refused'; } catch { return 'refused'; }
}

const ORDER_RE = /^order_[A-Za-z0-9]+$/;
const PAYMENT_RE = /^pay_[A-Za-z0-9]+$/;
const adminClient = () => clients(new Request('https://localhost')).admin;
// A payment message whose signature is wrong: only a number per hour, for System health.
export async function countBadSignature() { try { await adminClient().rpc('count_security_event', { p_kind: 'bad_payment_signature' }); } catch { /* the refusal itself matters more */ } }

export async function saveRideOrder(paymentId: string, orderId: string) {
  const { data, error } = await adminClient().from('ride_payments')
    .update({ gateway_order_id: orderId, state: 'ready', updated_at: new Date().toISOString() })
    .eq('id', paymentId).eq('state', 'creating').select('id');
  if (error || data?.length !== 1) throw new Error('ORDER_SAVE_FAILED');
}

export async function createRideOrder(payment: RidePayment) {
  const order = await rideRazorpay(payment.mode, 'orders', {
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
  const found = await rideRazorpay(payment.mode, `orders?receipt=${encodeURIComponent(payment.id)}&count=100`);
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
export async function recordRidePayment(paymentId: string, orderId: string, mode: RideMode) {
  if (!PAYMENT_RE.test(paymentId)) throw new Error('INVALID_PAYMENT_ID');
  const payment = await rideRazorpay(mode, `payments/${paymentId}`);
  if (payment.id !== paymentId || payment.order_id !== orderId) throw new Error('PAYMENT_MISMATCH');
  if (!['captured', 'refunded'].includes(payment.status) || payment.captured !== true) return { status: 'pending' };
  const { error } = await adminClient().rpc('record_ride_payment', {
    p_order_id: orderId, p_payment_id: paymentId, p_amount_paise: payment.amount, p_currency: payment.currency,
    p_method: payment.method || null,
    // The charge of Razorpay with its tax, for the books.
    p_gateway_fee_paise: Number.isInteger(payment.fee) ? payment.fee : null,
    p_paid_at: new Date(Number.isFinite(payment.created_at) ? payment.created_at * 1000 : Date.now()).toISOString(),
  });
  if (error) throw new Error('PAYMENT_RECORD_FAILED');
  if (payment.amount_refunded > 0) await syncRideRefunds(paymentId, mode);
  return { status: 'paid' };
}

export async function syncRideRefunds(paymentId: string, mode: RideMode) {
  if (!PAYMENT_RE.test(paymentId)) throw new Error('INVALID_PAYMENT_ID');
  const refunds = await rideRazorpay(mode, `payments/${paymentId}/refunds?count=100`);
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
export async function reconcileRideOrder(orderId: string, mode: RideMode) {
  const result = await rideRazorpay(mode, `orders/${orderId}/payments`);
  if (!Array.isArray(result.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  const mine = result.items.filter((p: { order_id: string }) => p.order_id === orderId);
  const captured = mine.find((p: { status: string }) => ['captured', 'refunded'].includes(p.status));
  if (captured) return await recordRidePayment(captured.id, orderId, mode);
  // The passenger is told once that a try has failed. Trying again stays possible.
  if (mine.length && mine.every((p: { status: string }) => p.status === 'failed')) await adminClient().rpc('note_ride_payment_failed', { p_order_id: orderId });
  return { status: mine.some((p: { status: string }) => p.status === 'authorized') ? 'pending' : 'unpaid' };
}
