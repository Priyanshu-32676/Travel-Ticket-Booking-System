import { capturePayment, json, validSignature } from '../_shared/razorpay.ts';

// Deploy with JWT verification disabled. Authentication is the webhook HMAC.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  if (!secret) return json({ error: 'WEBHOOK_NOT_CONFIGURED' }, 503);
  const raw = await req.text();
  if (!await validSignature(raw, req.headers.get('x-razorpay-signature') || '', secret)) {
    return json({ error: 'INVALID_SIGNATURE' }, 401);
  }
  try {
    const event = JSON.parse(raw);
    if (event.event !== 'payment.captured') return json({ received: true });
    const id = event.payload?.payment?.entity?.id;
    if (typeof id !== 'string') return json({ error: 'INVALID_EVENT' }, 400);
    const result = await capturePayment(id);
    if (result?.status === 'pending') return json({ error: 'CAPTURE_PENDING' }, 503);
    return json({ received: true });
  } catch { return json({ error: 'CAPTURE_RECORD_FAILED' }, 503); }
});
