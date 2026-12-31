import { json, validSignature } from '../_shared/razorpay.ts';
import { countBadSignature, isRideOrder, recordRidePayment, rideRazorpay } from '../_shared/ridePayments.ts';

// Deploy without JWT verification: Razorpay signs the raw body instead.
// Only for live payments. Sandbox payments are found by the check that runs every few minutes.
async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const secret = Deno.env.get('RIDEMATE_RAZORPAY_WEBHOOK_SECRET') || Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  if (!secret) return json({ error: 'WEBHOOK_NOT_CONFIGURED' }, 503);
  const raw = await req.text();
  if (raw.length > 1024 * 1024) return json({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  if (!await validSignature(raw, req.headers.get('x-razorpay-signature') || '', secret)) { await countBadSignature(); return json({ error: 'INVALID_SIGNATURE' }, 401); }
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: 'INVALID_EVENT' }, 400); }
  if (!['payment.captured', 'refund.processed'].includes(event.event)) return json({ received: true, ignored: true });
  const id = event.event === 'payment.captured' ? event.payload?.payment?.entity?.id : event.payload?.refund?.entity?.payment_id;
  if (typeof id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(id)) return json({ error: 'INVALID_EVENT' }, 400);
  try {
    const payment = await rideRazorpay('live', `payments/${id}`);
    // Razorpay sends every payment of the account to every webhook. Ticket payments are not ours.
    if (!await isRideOrder(payment.order_id)) return json({ received: true, ignored: true });
    const { status } = await recordRidePayment(id, payment.order_id, 'live');
    return status === 'paid' ? json({ received: true }) : json({ error: 'CAPTURE_PENDING' }, 503);
  } catch { return json({ error: 'WEBHOOK_PROCESSING_FAILED' }, 503); }
}

Deno.serve(handler);
