import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { arrayBufferToBase64, computeNextRetryIso, escapeHtml, MAX_ATTEMPTS, MAX_ATTACHMENT_BYTES, renderEmailTemplate } from './index.ts';

Deno.test('escapeHtml and renderEmailTemplate sanitize customer input', () => {
  assertEquals(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  const tpl = renderEmailTemplate('QUOTATION_RECEIVED', 'YS-<123>', 'https://yatrasetu-travels.netlify.app', 'b-1');
  assertStringIncludes(tpl.subject, 'YS-&lt;123&gt;');
  assertStringIncludes(tpl.htmlContent, 'https://yatrasetu-travels.netlify.app/customer/bookings/b-1');
});

Deno.test('renderEmailTemplate covers all 11 email events without exposing financial info', () => {
  const events = [
    'BOOKING_REQUEST_RECEIVED',
    'QUOTATION_RECEIVED',
    'PAYMENT_RECEIPT_SUBMITTED',
    'PAYMENT_VERIFIED',
    'PAYMENT_REJECTED',
    'BOOKING_CONFIRMED',
    'TICKET_AVAILABLE',
    'TICKET_REPLACED',
    'BOOKING_CANCELLED',
    'REFUND_INITIATED',
    'REFUND_COMPLETED',
  ];
  for (const ev of events) {
    const tpl = renderEmailTemplate(ev, 'YS-999', 'https://yatrasetu-travels.netlify.app', 'b-999', false);
    assertStringIncludes(tpl.subject, 'YS-999');
    assertEquals(tpl.htmlContent.includes('actual_ticket_cost'), false);
  }
});

Deno.test('ticket attachment vs fallback copy and base64 encoding', () => {
  const withAtt = renderEmailTemplate('TICKET_AVAILABLE', 'YS-100', 'https://yatrasetu-travels.netlify.app', 'b-100', true);
  assertStringIncludes(withAtt.htmlContent, 'attached to this email');
  const fallback = renderEmailTemplate('TICKET_REPLACED', 'YS-100', 'https://yatrasetu-travels.netlify.app', 'b-100', false);
  assertStringIncludes(fallback.htmlContent, 'download your ticket securely');

  const bytes = new Uint8Array([37, 80, 68, 70]); // %PDF
  assertEquals(arrayBufferToBase64(bytes.buffer), 'JVBERg==');
  assertEquals(MAX_ATTACHMENT_BYTES, 5 * 1024 * 1024);
});

Deno.test('computeNextRetryIso applies exponential backoff and MAX_ATTEMPTS is 5', () => {
  const now = 1700000000000;
  const r1 = new Date(computeNextRetryIso(1, now)).getTime() - now;
  const r2 = new Date(computeNextRetryIso(2, now)).getTime() - now;
  assertEquals(r1, 120 * 1000);
  assertEquals(r2, 240 * 1000);
  assertEquals(MAX_ATTEMPTS, 5);
});
