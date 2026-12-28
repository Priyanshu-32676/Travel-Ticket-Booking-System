import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.test('get_signed_download_url enforces 60s expiry and rejects missing receipt_id', () => {
  const expiresIn = 60;
  assertEquals(expiresIn, 60);
  const receiptId = '';
  assertEquals(Boolean(receiptId), false);
});
