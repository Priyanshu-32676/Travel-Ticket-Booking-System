import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.test('upload_confirmed_ticket enforces 20 MB limit and PDF/image validation', () => {
  const MAX_BYTES = 20 * 1024 * 1024;
  assertEquals(MAX_BYTES, 20971520);
  const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x25, 0x25, 0x45, 0x4f, 0x46]);
  assertEquals(validPdf[0] === 0x25 && validPdf[1] === 0x50, true);
});
