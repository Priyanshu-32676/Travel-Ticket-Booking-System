import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function clients(req: Request) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = req.headers.get('Authorization') || '';
  return {
    user: createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } }),
    admin: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
  };
}

export async function authenticateCustomer(req: Request) {
  const bearer = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!bearer) return { error: 'AUTH_REQUIRED', status: 401 } as const;
  const { user } = clients(req);
  // Edge Functions have no browser session. Validate the caller's token explicitly.
  const { data, error } = await user.auth.getUser(bearer);
  if (error || !data.user) return { error: 'AUTH_REQUIRED', status: 401 } as const;
  if (!data.user.email_confirmed_at) return { error: 'EMAIL_NOT_CONFIRMED', status: 403 } as const;
  const { data: role, error: roleError } = await user.from('user_roles')
    .select('role').eq('user_id', data.user.id).single();
  if (roleError) return { error: 'ROLE_CHECK_FAILED', status: 503 } as const;
  if (role?.role !== 'customer') return { error: 'FORBIDDEN_ROLE', status: 403 } as const;
  return { customer: data.user } as const;
}

export function credentials() {
  const key = Deno.env.get('RAZORPAY_KEY_ID');
  const secret = Deno.env.get('RAZORPAY_KEY_SECRET');
  if (!key || !secret) throw new Error('GATEWAY_NOT_CONFIGURED');
  return { key, secret };
}

export async function razorpay(path: string, body?: unknown) {
  const { key, secret } = credentials();
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('GATEWAY_REQUEST_FAILED');
  return await res.json();
}

export async function validSignature(message: string, signature: string, secret: string) {
  if (!/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g)!, (part) => parseInt(part, 16));
  return await crypto.subtle.verify('HMAC', key, bytes, encoder.encode(message));
}

export async function capturePayment(paymentId: string, expectedOrderId?: string) {
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) throw new Error('INVALID_PAYMENT_ID');
  const payment = await razorpay(`payments/${paymentId}`);
  if (payment.id !== paymentId || !/^order_[A-Za-z0-9]+$/.test(payment.order_id || '') ||
      (expectedOrderId && payment.order_id !== expectedOrderId)) throw new Error('PAYMENT_MISMATCH');
  if (!['captured', 'refunded'].includes(payment.status) || payment.captured !== true) return { status: 'pending' };
  const { admin } = clients(new Request('https://localhost'));
  const { data, error } = await admin.rpc('record_captured_razorpay_payment', {
    p_order_id: payment.order_id, p_payment_id: payment.id,
    p_amount_paise: payment.amount, p_currency: payment.currency,
    p_method: payment.method || null, p_paid_at: paymentDate(payment.created_at),
  });
  if (error) throw new Error('CAPTURE_RECORD_FAILED');
  if (payment.amount_refunded > 0 && ['partial','full'].includes(payment.refund_status)) await syncRefund(payment, 'processed').catch(() => {});
  await kickReceiptWorker();
  return data;
}

function paymentDate(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? new Date(value * 1000).toISOString() : new Date().toISOString();
}

export async function syncAttempt(payment: Record<string, any>) {
  if (!/^pay_[A-Za-z0-9]+$/.test(payment.id || '') || !/^order_[A-Za-z0-9]+$/.test(payment.order_id || '')) return false;
  const status = payment.status === 'refunded' ? 'captured' : payment.status;
  if (!['created','authorized','captured','failed'].includes(status)) return false;
  if (status === 'captured' && payment.captured !== true) return false;
  const { admin } = clients(new Request('https://localhost'));
  const { data, error } = await admin.rpc('sync_razorpay_attempt', {
    p_order: payment.order_id, p_payment: payment.id, p_amount: payment.amount, p_currency: payment.currency,
    p_status: status, p_method: payment.method || null, p_created: paymentDate(payment.created_at),
  });
  if (error) throw new Error('ATTEMPT_SYNC_FAILED');
  return data === true;
}

export async function syncRefund(payment: Record<string, any>, refundStatus: string) {
  if (!/^pay_[A-Za-z0-9]+$/.test(payment.id || '') || !Number.isSafeInteger(payment.amount_refunded)) return;
  const amount = refundStatus === 'processed' ? payment.amount_refunded : 0;
  const state = refundStatus === 'failed' ? 'failed' : refundStatus !== 'processed' ? 'processing'
    : amount >= payment.amount ? 'refunded' : amount > 0 ? 'partial' : 'processing';
  const { admin } = clients(new Request('https://localhost'));
  const { error } = await admin.rpc('sync_razorpay_refund', { p_payment: payment.id, p_amount: amount, p_state: state });
  if (error) throw new Error('REFUND_SYNC_FAILED');
}

async function kickReceiptWorker() {
  const secret = Deno.env.get('RECEIPT_WORKER_SECRET'), url = Deno.env.get('SUPABASE_URL');
  if (!secret || !url) return;
  const request = fetch(url + '/functions/v1/generate_payment_receipt', {
    method: 'POST', headers: { 'x-receipt-worker-secret': secret }, signal: AbortSignal.timeout(30000),
  }).catch(() => {});
  const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(request);
  else await Promise.race([request, new Promise(resolve => setTimeout(resolve, 1200))]);
}

// A timed-out order creation may have succeeded at Razorpay. Recover by the
// server-generated receipt without issuing another create request.
export async function recoverCreatingOrder(order: { id: string; amount_paise: number; currency: string }) {
  const found = await razorpay('orders?receipt=' + encodeURIComponent(order.id) + '&count=100');
  if (!Array.isArray(found.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  const matches = found.items.filter((item: Record<string, unknown>) =>
    item.receipt === order.id && item.amount === order.amount_paise && item.currency === order.currency &&
    typeof item.id === 'string' && /^order_[A-Za-z0-9]+$/.test(item.id));
  if (matches.length !== 1) return null;
  const { admin } = clients(new Request('https://localhost'));
  const { error } = await admin.from('razorpay_orders').update({
    gateway_order_id: matches[0].id, state: 'ready', updated_at: new Date().toISOString(),
  }).eq('id', order.id).eq('state', 'creating');
  if (error) throw new Error('ORDER_RECOVERY_FAILED');
  return matches[0].id as string;
}

export async function knownOrder(orderId: string) {
  const { admin } = clients(new Request('https://localhost'));
  const { data, error } = await admin.from('razorpay_orders').select('id').eq('gateway_order_id', orderId).maybeSingle();
  if (error) throw new Error('ORDER_LOOKUP_FAILED');
  return Boolean(data);
}

// Recover a missed browser callback from the gateway before allowing another attempt.
export async function reconcileOrder(orderId: string) {
  if (!/^order_[A-Za-z0-9]+$/.test(orderId)) throw new Error('INVALID_ORDER_ID');
  const result = await razorpay('orders/' + orderId + '/payments');
  if (!Array.isArray(result.items)) throw new Error('INVALID_GATEWAY_RESPONSE');
  for (const payment of result.items) {
    if (payment.order_id === orderId && !['captured','refunded'].includes(payment.status)) await syncAttempt(payment);
  }
  const captured = result.items.find((p: { status: string; id: string; order_id: string }) =>
    p.order_id === orderId && ['captured', 'refunded'].includes(p.status));
  if (captured) return await capturePayment(captured.id, orderId);
  const pending = result.items.some((p: { status: string; order_id: string }) =>
    p.order_id === orderId && ['authorized', 'created'].includes(p.status));
  return { status: pending ? 'pending' : 'unpaid' };
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
