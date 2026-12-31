import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { detectRideDocMime, isActivePdf, MAX_DOC_BYTES, plainError, readDetails } from './index.ts';

Deno.test('detectRideDocMime validates JPEG, PNG, WEBP, PDF and blocks PDF for vehicle_photo', () => {
  assertEquals(detectRideDocMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'identity_age'), 'image/jpeg');
  assertEquals(detectRideDocMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'vehicle_photo'), 'image/png');
  assertEquals(detectRideDocMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'rc'), 'application/pdf');
  assertEquals(detectRideDocMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'vehicle_photo'), null);
  assertEquals(detectRideDocMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'profile_photo'), null);
  assertEquals(detectRideDocMime(new TextEncoder().encode('RIFF1234WEBPxxxx'), 'profile_photo'), 'image/webp');
  assertEquals(detectRideDocMime(new Uint8Array([0x00, 0x01, 0x02]), 'rc'), null);
  assertEquals(MAX_DOC_BYTES, 5 * 1024 * 1024);
});

Deno.test('a PDF with active content is refused, a plain scan is not', () => {
  const pdf = (s: string) => new TextEncoder().encode(`%PDF-1.4\n1 0 obj << ${s} >> endobj\n%%EOF`);
  assertEquals(isActivePdf(pdf('/Type /Catalog /Pages 2 0 R')), false);
  for (const bad of ['/OpenAction 3 0 R', '/S /JavaScript /JS (x)', '/S /Launch', '/Type /EmbeddedFile']) assertEquals(isActivePdf(pdf(bad)), true);
});

Deno.test('the member reads the reason, never an internal database message', () => {
  assertEquals(plainError('DUPLICATE_FILE: You already sent this file'), 'You already sent this file');
  assertEquals(plainError('permission denied for table ride_documents'), 'This document could not be saved. Please try again.');
  assertEquals(plainError(undefined), 'This document could not be saved. Please try again.');
});

Deno.test('only known fields are passed on', () => {
  const form = new FormData();
  for (const [k, v] of [['doc_category', 'driving_licence'], ['doc_number', ' AP39 2011 0012345 '], ['licence_classes', 'MCWG, LMV'], ['status', 'approved'], ['side', '']]) form.set(k, v);
  assertEquals(readDetails(form), { doc_category: 'driving_licence', doc_number: 'AP39 2011 0012345', licence_classes: ['MCWG', 'LMV'] });
});
