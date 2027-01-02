import { validSignature } from './razorpay.ts';

Deno.test('Razorpay signatures bind the exact order and payment', async () => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode('test-secret'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode('order_test|pay_test')));
  const signature = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  if (!await validSignature('order_test|pay_test', signature, 'test-secret')) throw new Error('Valid signature rejected');
  if (await validSignature('order_other|pay_test', signature, 'test-secret')) throw new Error('Changed order accepted');
  if (await validSignature('order_test|pay_test', signature, 'other-secret')) throw new Error('Wrong secret accepted');
  if (await validSignature('order_test|pay_test', 'invalid', 'test-secret')) throw new Error('Malformed signature accepted');
});

Deno.test('Webhook signatures bind the raw body', async () => {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode('webhook-test'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = '{"event":"payment.failed"}';
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(raw)));
  const signature = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  if (!await validSignature(raw, signature, 'webhook-test')) throw new Error('Raw body rejected');
  if (await validSignature('{ "event":"payment.failed"}', signature, 'webhook-test')) throw new Error('Modified body accepted');
});
