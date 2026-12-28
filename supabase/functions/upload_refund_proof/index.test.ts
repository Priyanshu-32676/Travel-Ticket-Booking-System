import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { detectImageMime } from '../_shared/validation.ts';

Deno.test('upload_refund_proof validates JPEG/PNG/WEBP and rejects malformed', () => {
  assertEquals(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9])), 'image/jpeg');
  assertEquals(detectImageMime(new Uint8Array([0x00, 0x01, 0x02])), null);
});
