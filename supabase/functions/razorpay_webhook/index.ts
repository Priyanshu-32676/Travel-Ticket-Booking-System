import { capturePayment, json, validSignature, razorpay, syncAttempt, syncRefund, knownOrder, clients } from '../_shared/razorpay.ts';

// JWT verification must be disabled for this endpoint. HMAC authenticates the raw body.
Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  if (!secret) return json({ error: 'WEBHOOK_NOT_CONFIGURED' }, 503);
  const raw = await req.text();
  if (raw.length > 1024 * 1024) return json({ error: 'PAYLOAD_TOO_LARGE' }, 413);
  if (!await validSignature(raw, req.headers.get('x-razorpay-signature') || '', secret)) {
    return json({ error: 'INVALID_SIGNATURE' }, 401);
  }
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: 'INVALID_EVENT' }, 400); }
  try {
    if (['payment.captured','payment.authorized','payment.failed'].includes(event.event)) {
      const id = event.payload?.payment?.entity?.id;
      if (typeof id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(id)) return json({ error: 'INVALID_EVENT' }, 400);
      const payment = await razorpay('payments/' + id);
      if (!/^order_[A-Za-z0-9]+$/.test(payment.order_id || '') || !await knownOrder(payment.order_id)) return json({ received: true, ignored: true });
      if (payment.status === 'captured' || payment.status === 'refunded') {
        const result = await capturePayment(id, payment.order_id);
        if (result.status === 'pending') return json({ error: 'CAPTURE_PENDING' }, 503);
      } else if (!await syncAttempt(payment)) return json({ received: true, ignored: true });
    } else if (['refund.created','refund.processed','refund.failed'].includes(event.event)) {
      const id = event.payload?.refund?.entity?.id;
      if (typeof id !== 'string' || !/^rfnd_[A-Za-z0-9]+$/.test(id)) return json({ error: 'INVALID_EVENT' }, 400);
      const refund = await razorpay('refunds/' + id);
      if (!/^pay_[A-Za-z0-9]+$/.test(refund.payment_id || '')) return json({ error: 'INVALID_EVENT' }, 400);
      const payment = await razorpay('payments/' + refund.payment_id);
      if (!/^order_[A-Za-z0-9]+$/.test(payment.order_id || '') || !await knownOrder(payment.order_id)) return json({ received: true, ignored: true });
      if (['captured','refunded'].includes(payment.status)) {
        const result = await capturePayment(payment.id, payment.order_id);
        if (result.status === 'pending') return json({ error: 'CAPTURE_PENDING' }, 503);
        await syncRefund(payment, refund.status);
        // A manually linked refund is completed only from provider-fetched evidence.
        const { admin } = clients(req);
        const { data: linked, error: lookupError } = await admin.from('refund_cases')
          .select('id,processed_by').eq('gateway_refund_id', id).eq('status', 'PROCESSING').maybeSingle();
        if (lookupError) throw new Error('REFUND_CASE_LOOKUP_FAILED');
        if (linked?.processed_by) {
          const { error } = await admin.rpc('manage_refund_case', { p_actor: linked.processed_by, p_action: 'record_gateway',
            p_data: { id: linked.id }, p_evidence: { payment_id: payment.id, captured: payment.captured === true,
              refund_id: refund.id, refund_payment_id: refund.payment_id, refund_amount: refund.amount, refund_status: refund.status } });
          if (error) throw new Error('REFUND_CASE_SYNC_FAILED');
        }
      }
    }
    return json({ received: true });
  } catch { return json({ error: 'WEBHOOK_PROCESSING_FAILED' }, 503); }
});
