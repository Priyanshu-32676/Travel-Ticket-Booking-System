import { withCors } from '../_shared/cors.ts';
import { authenticateCustomer, capturePayment, clients, credentials, json, validSignature } from '../_shared/razorpay.ts';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const auth = await authenticateCustomer(req);
  if ('error' in auth) return json({ error: auth.error }, auth.status);
  const { customer } = auth;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
  if (typeof razorpay_order_id !== 'string' || !/^order_[A-Za-z0-9]+$/.test(razorpay_order_id) ||
      typeof razorpay_payment_id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(razorpay_payment_id) ||
      typeof razorpay_signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(razorpay_signature)) {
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
