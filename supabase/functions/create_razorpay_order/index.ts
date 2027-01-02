import { withCors } from '../_shared/cors.ts';
import { safeError, UUID } from '../_shared/staff.ts';
import { authenticateCustomer, clients, credentials, json, razorpay, reconcileOrder, recoverCreatingOrder } from '../_shared/razorpay.ts';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const auth = await authenticateCustomer(req);
  if ('error' in auth) return json({ error: auth.error }, auth.status);
  const { customer } = auth;
  let key: string;
  try { key = credentials().key; } catch { return json({ error: 'GATEWAY_NOT_CONFIGURED' }, 503); }
  const { booking_id, quotation_id } = await req.json().catch(() => ({})) ?? {};
  if (!UUID.test(String(booking_id)) || !UUID.test(String(quotation_id))) return json({ error: 'VALIDATION_ERROR' }, 400);
  const { admin } = clients(req);
  const { data: order, error } = await admin.rpc('reserve_razorpay_order', {
    p_customer_id: customer.id, p_booking_id: booking_id, p_quotation_id: quotation_id,
  });
  if (error || !order) return json({ error: error ? safeError(error.message) : 'ORDER_FAILED' }, 400);
  if (!Number.isSafeInteger(order.amount_paise) || order.amount_paise < 100) {
    return json({ error: 'AMOUNT_BELOW_MINIMUM' }, 400);
  }
  let orderId = order.gateway_order_id;
  if (order.state === 'creating' && !order.fresh) {
    try { orderId = await recoverCreatingOrder(order); } catch { return json({ error: 'ORDER_RECONCILIATION_REQUIRED' }, 503); }
    if (!orderId) return json({ error: 'ORDER_RECONCILIATION_REQUIRED' }, 409);
    order.state = 'ready';
  }
  if (!order.fresh && order.state === 'ready' && orderId) {
    try {
      const reconciliation = await reconcileOrder(orderId);
      if (reconciliation.status !== 'unpaid') return json({ error: 'PAYMENT_PROCESSING' }, 409);
    } catch { return json({ error: 'PAYMENT_PROCESSING' }, 503); }
  }
  if (order.fresh) {
    // A timeout may still create an order. Leave the reservation in creating state for reconciliation.
    let created;
    try {
      created = await razorpay('orders', { amount: order.amount_paise, currency: order.currency, receipt: order.id, partial_payment: false });
    } catch { return json({ error: 'ORDER_RECONCILIATION_REQUIRED' }, 500); }
    if (!/^order_[A-Za-z0-9]+$/.test(created.id || '') || created.amount !== order.amount_paise || created.currency !== order.currency) {
      return json({ error: 'ORDER_RECONCILIATION_REQUIRED' }, 503);
    }
    orderId = created.id;
    const { error: saveError } = await admin.from('razorpay_orders').update({
      gateway_order_id: orderId, state: 'ready', updated_at: new Date().toISOString(),
    }).eq('id', order.id).eq('state', 'creating');
    if (saveError) return json({ error: 'ORDER_RECONCILIATION_REQUIRED' }, 503);
  }
  if (order.state === 'captured') return json({ error: 'PAYMENT_ALREADY_EXISTS' }, 409);
  return json({ key_id: key, order_id: orderId, amount: order.amount_paise, currency: order.currency });
}));
