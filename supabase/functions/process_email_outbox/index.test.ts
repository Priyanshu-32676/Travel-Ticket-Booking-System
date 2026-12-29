import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  arrayBufferToBase64,
  computeNextRetryIso,
  escapeHtml,
  isAuthorizedSchedulerRequest,
  MAX_ATTEMPTS,
  MAX_ATTACHMENT_BYTES,
  updateOutboxRow,
} from './index.ts';

Deno.test('escapeHtml sanitizes customer input', () => {
  assertEquals(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
});

Deno.test('base64 encoding and MAX_ATTACHMENT_BYTES', () => {
  const bytes = new Uint8Array([37, 80, 68, 70]);
  assertEquals(arrayBufferToBase64(bytes.buffer), 'JVBERg==');
  assertEquals(MAX_ATTACHMENT_BYTES, 5 * 1024 * 1024);
});

Deno.test('computeNextRetryIso applies exponential backoff and MAX_ATTEMPTS is 5', () => {
  const now = 1700000000000;
  assertEquals(new Date(computeNextRetryIso(1, now)).getTime() - now, 120 * 1000);
  assertEquals(new Date(computeNextRetryIso(2, now)).getTime() - now, 240 * 1000);
  assertEquals(MAX_ATTEMPTS, 5);
});

Deno.test('isAuthorizedSchedulerRequest enforces constant-time EMAIL_SCHEDULER_SECRET and rejects forged/missing credentials', () => {
  const secret = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6';
  const forgedJwt = `${btoa('{"alg":"HS256"}')}.${btoa('{"role":"service_role"}')}.sig`;

  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost'), secret), false);
  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost', { headers: { 'x-scheduler-secret': 'wrong' } }), secret), false);
  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost', { headers: { 'x-scheduler-secret': secret } }), ''), false);
  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost', { headers: { Authorization: 'Bearer cust-jwt' } }), secret), false);
  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost', { headers: { Authorization: `Bearer ${forgedJwt}` } }), secret), false);
  assertEquals(isAuthorizedSchedulerRequest(new Request('http://localhost', { headers: { 'x-scheduler-secret': secret } }), secret), true);
});

Deno.test('updateOutboxRow succeeds when 1 row updated and throws on DB error or 0 rows', async () => {
  const okClient = { from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [{ id: 'row-1' }], error: null }) }) }) }) };
  await updateOutboxRow(okClient, 'row-1', { status: 'sent' });

  const errClient = { from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: null, error: { message: 'permission denied' } }) }) }) }) };
  await assertRejects(() => updateOutboxRow(errClient, 'row-1', { status: 'sent' }), Error, 'DB_UPDATE_FAILED');

  const zeroClient = { from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }) }) };
  await assertRejects(() => updateOutboxRow(zeroClient, 'row-1', { status: 'sent' }), Error, 'DB_UPDATE_ROW_MISMATCH');
});
