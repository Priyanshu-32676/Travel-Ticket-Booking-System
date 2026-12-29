import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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
  if (payment.status !== 'captured' || payment.captured !== true) return { status: 'pending' };
  const { admin } = clients(new Request('https://localhost'));
  const { data, error } = await admin.rpc('capture_razorpay_payment', {
    p_order_id: payment.order_id, p_payment_id: payment.id,
    p_amount_paise: payment.amount, p_currency: payment.currency,
  });
  if (error) throw new Error('CAPTURE_RECORD_FAILED');
  return data;
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
