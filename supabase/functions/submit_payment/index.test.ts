import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

function detectMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf';
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return null;
}

Deno.test('detectMime identifies JPEG, PNG, PDF, WEBP and rejects invalid', () => {
  assertEquals(detectMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assertEquals(detectMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), 'image/png');
  assertEquals(detectMime(new Uint8Array([0x25, 0x50, 0x44, 0x46])), 'application/pdf');
  assertEquals(detectMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
  assertEquals(detectMime(new Uint8Array([0x00, 0x01, 0x02])), null);
  assertEquals(detectMime(new Uint8Array([])), null);
});
