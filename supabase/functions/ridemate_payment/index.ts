import { withCors } from '../_shared/cors.ts';
import { authenticateCustomer, clients, json, validSignature } from '../_shared/razorpay.ts';
import { countBadSignature, createRideOrder, reconcileRideOrder, recordRidePayment, recoverRideOrder, rideGatewayState, rideKeys, syncRideRefunds } from '../_shared/ridePayments.ts';

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// action 'create': passenger opens checkout. 'verify': checks the result, with or without
// the browser's callback. 'sync_refund': a reviewer checks a refund made in Razorpay.
// 'status': a reviewer asks which Razorpay keys work. No key is ever part of the answer.
async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const body = await req.json().catch(() => null);
  if (body?.action === 'status') {
    // The database function itself checks that the caller is a designated reviewer.
    const { error } = await clients(req).user.rpc('get_ride_payment_testers');
    if (error) return json({ error: 'FORBIDDEN_ROLE' }, 403);
    const [test, live] = await Promise.all([rideGatewayState('test'), rideGatewayState('live')]);
    return json({ test, live });
  }
  if (!UUID_RE.test(body?.id ?? '')) return json({ error: 'VALIDATION_ERROR' }, 400);

  if (body.action === 'sync_refund') {
    // The database function itself checks that the caller is a designated reviewer.
    const { data: paymentId, error } = await clients(req).user.rpc('get_ride_payment_gateway_id', { p_payment_id: body.id });
    if (error) return json({ error: 'FORBIDDEN_ROLE' }, 403);
    if (!paymentId) return json({ error: 'NOT_FOUND' }, 404);
    const { data: row } = await clients(req).admin.from('ride_payments').select('mode').eq('id', body.id).maybeSingle();
    if (!row) return json({ error: 'NOT_FOUND' }, 404);
    try { return json({ refunded_paise: await syncRideRefunds(paymentId, row.mode) }); }
    catch { return json({ error: 'GATEWAY_REQUEST_FAILED' }, 503); }
  }

  const auth = await authenticateCustomer(req);
  if ('error' in auth) return json({ error: auth.error }, auth.status);
  const { admin } = clients(req);

  if (body.action === 'create') {
    const { data: payment, error } = await admin.rpc('reserve_ride_payment', { p_passenger_id: auth.customer.id, p_booking_id: body.id });
    if (error || !payment) return json({ error: error?.message?.split(':')[0] || 'ORDER_FAILED' }, 400);
    let key: string;
    try { key = rideKeys(payment.mode).key; } catch {
      // Without keys no order can exist at Razorpay. Drop the empty record, or the passenger could never pay later.
      if (payment.fresh) await admin.from('ride_payments').delete().eq('id', payment.id).eq('state', 'creating');
      return json({ error: 'GATEWAY_NOT_CONFIGURED' }, 503);
    }
    let orderId: string | null = payment.gateway_order_id;
    try {
      if (payment.fresh) orderId = await createRideOrder(payment);
      else {
        if (!orderId) orderId = await recoverRideOrder(payment);
        if (!orderId) return json({ error: 'PAYMENT_PROCESSING' }, 409);
        const { status } = await reconcileRideOrder(orderId, payment.mode);
        if (status === 'paid') return json({ error: 'ALREADY_PAID' }, 409);
        if (status !== 'unpaid') return json({ error: 'PAYMENT_PROCESSING' }, 409);
      }
    } catch { return json({ error: 'PAYMENT_PROCESSING' }, 503); }
    return json({ key_id: key, test: payment.mode === 'test', order_id: orderId, amount: payment.amount_paise, currency: payment.currency, reference: payment.booking_reference });
  }

  if (body.action === 'verify') {
    const { data: payment, error } = await admin.from('ride_payments').select('id, amount_paise, currency, state, gateway_order_id, mode')
      .eq('booking_id', body.id).eq('passenger_id', auth.customer.id).maybeSingle();
    if (error) return json({ error: 'ORDER_LOOKUP_FAILED' }, 503);
    if (!payment) return json({ status: 'unpaid' });
    if (!['creating', 'ready'].includes(payment.state)) return json({ status: 'paid' });
    try {
      const orderId = payment.gateway_order_id ?? await recoverRideOrder(payment);
      if (!orderId) return json({ status: 'pending' });
      const { razorpay_payment_id: paymentId, razorpay_signature: signature } = body;
      if (typeof paymentId === 'string' && typeof signature === 'string') {
        if (!await validSignature(`${orderId}|${paymentId}`, signature, rideKeys(payment.mode).secret)) { await countBadSignature(); return json({ error: 'INVALID_SIGNATURE' }, 400); }
        return json(await recordRidePayment(paymentId, orderId, payment.mode));
      }
      return json(await reconcileRideOrder(orderId, payment.mode));
    } catch { return json({ error: 'PAYMENT_VERIFICATION_PENDING' }, 503); }
  }
  return json({ error: 'VALIDATION_ERROR' }, 400);
}

Deno.serve(withCors(handler));
