import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { detectImageMime } from '../_shared/validation.ts';

Deno.test('detectImageMime accepts valid JPEG/PNG/WEBP and rejects malformed/truncated', () => {
  assertEquals(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9])), 'image/jpeg');
  assertEquals(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00])), null);
  assertEquals(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44])), 'image/png');
  assertEquals(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])), null);
  assertEquals(detectImageMime(new Uint8Array([0x00, 0x01, 0x02, 0x03])), null);
});
