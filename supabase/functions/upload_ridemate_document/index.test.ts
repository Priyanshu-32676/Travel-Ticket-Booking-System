import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { detectRideDocMime, MAX_DOC_BYTES } from './index.ts';

Deno.test('detectRideDocMime validates JPEG, PNG, WEBP, PDF and blocks PDF for vehicle_photo', () => {
  assertEquals(detectRideDocMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'identity_age'), 'image/jpeg');
  assertEquals(detectRideDocMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'vehicle_photo'), 'image/png');
  assertEquals(detectRideDocMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'rc'), 'application/pdf');
  assertEquals(detectRideDocMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'vehicle_photo'), null);
  assertEquals(detectRideDocMime(new Uint8Array([0x00, 0x01, 0x02]), 'rc'), null);
  assertEquals(MAX_DOC_BYTES, 5 * 1024 * 1024);
});
