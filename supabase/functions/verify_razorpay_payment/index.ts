import { withCors } from '../_shared/cors.ts';
import { capturePayment, clients, credentials, json, validSignature, verifiedCustomer } from '../_shared/razorpay.ts';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const customer = await verifiedCustomer(req);
  if (!customer) return json({ error: 'AUTH_REQUIRED' }, 401);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
  if (typeof razorpay_order_id !== 'string' || typeof razorpay_payment_id !== 'string' || typeof razorpay_signature !== 'string') {
    return json({ error: 'VALIDATION_ERROR' }, 400);
  }
  const { admin } = clients(req);
  const { data: order } = await admin.from('razorpay_orders').select('gateway_order_id, customer_id')
    .eq('gateway_order_id', razorpay_order_id).eq('customer_id', customer.id).maybeSingle();
  if (!order) return json({ error: 'ORDER_NOT_FOUND' }, 403);
  try {
    const { secret } = credentials();
    if (!await validSignature(`${order.gateway_order_id}|${razorpay_payment_id}`, razorpay_signature, secret)) {
      return json({ error: 'INVALID_SIGNATURE' }, 400);
    }
    return json(await capturePayment(razorpay_payment_id, order.gateway_order_id));
  } catch { return json({ error: 'PAYMENT_VERIFICATION_PENDING' }, 503); }
}));
