import { clients, json } from '../_shared/razorpay.ts';
import { razorpaySecretNames, reconcileRideOrder, recoverRideOrder, rideGatewayState, syncRideRefunds } from '../_shared/ridePayments.ts';
import { isAuthorizedSchedulerRequest } from '../_shared/scheduler.ts';

// Every few minutes: asks Razorpay about RideMate payments that are still open and refunds that are still due.
// So nothing gets lost when a passenger closes the browser after paying, even without a webhook.
const DAYS = 5; // a UPI payment can still arrive some days later

async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!isAuthorizedSchedulerRequest(req, Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '')) return json({ error: 'UNAUTHORIZED' }, 401);
  const body = await req.json().catch(() => null);
  if (body?.check === true) {
    const [test, live] = await Promise.all([rideGatewayState('test'), rideGatewayState('live')]);
    return json({ test, live, names: razorpaySecretNames() });
  }
  const { admin } = clients(req);
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString();
  const [open, due] = await Promise.all([
    admin.from('ride_payments').select('id, amount_paise, currency, state, gateway_order_id, mode').in('state', ['creating', 'ready']).gte('created_at', since).order('created_at', { ascending: false }).limit(40),
    admin.from('ride_payments').select('gateway_payment_id, mode').eq('state', 'refund_due').order('created_at').limit(40),
  ]);
  if (open.error || due.error) return json({ error: 'LIST_FAILED' }, 503);
  const result = { checked: 0, paid: 0, refunds: 0, failed: 0 };
  for (const payment of open.data) {
    result.checked++;
    try {
      const orderId = payment.gateway_order_id ?? await recoverRideOrder(payment);
      if (orderId && (await reconcileRideOrder(orderId, payment.mode)).status === 'paid') result.paid++;
    } catch { result.failed++; } // the next run tries again
  }
  for (const { gateway_payment_id: id, mode } of due.data) {
    try { if (await syncRideRefunds(id, mode) > 0) result.refunds++; } catch { result.failed++; }
  }
  return json(result, result.failed ? 503 : 200);
}

Deno.serve(handler);
