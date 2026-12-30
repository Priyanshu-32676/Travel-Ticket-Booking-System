import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { SIGNED_URL_EXPIRY_SECONDS } from './index.ts';

Deno.test('get_ridemate_doc_signed_url enforces 60s signed URL expiry', () => {
  assertEquals(SIGNED_URL_EXPIRY_SECONDS, 60);
});
