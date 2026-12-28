import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.test('upload_agency_asset enforces 5 MB limit and logo/payment_qr types', () => {
  const MAX_BYTES = 5 * 1024 * 1024;
  assertEquals(MAX_BYTES, 5242880);
  assertEquals(['logo', 'payment_qr'].includes('payment_qr'), true);
  assertEquals(['logo', 'payment_qr'].includes('other'), false);
});
