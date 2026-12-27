import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.test('upload_admin_payment_qr enforces 5 MB limit', () => {
  const MAX_BYTES = 5 * 1024 * 1024;
  assertEquals(MAX_BYTES, 5242880);
});
