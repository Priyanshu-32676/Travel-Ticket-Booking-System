import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cleanImage, isActivePdf, isUnsafePdf } from './rideFiles.ts';

const t = (s: string) => new TextEncoder().encode(s);
const join = (...p: (Uint8Array | number[])[]) => new Uint8Array(p.flatMap((x) => [...x]));
const has = (b: Uint8Array | null, s: string) => new TextDecoder('latin1').decode(b!).includes(s);
const jpegPart = (kind: number, body: Uint8Array) => join([0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255], body);
const pngPart = (name: string, body: Uint8Array) => join([0, 0, body.length >> 8, body.length & 255], t(name), body, [0, 0, 0, 0]);
const webpPart = (name: string, body: Uint8Array) => join(t(name), [body.length & 255, body.length >> 8, 0, 0], body, body.length % 2 ? [0] : []);

Deno.test('a photo loses place, phone and comments, and keeps picture, colours and turn', () => {
  const exif = join(t('Exif\0\0'), t('II'), [42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0], t('GPS 16.44 80.62 PhoneModel'));
  const data = join([0xff, 0xd8], jpegPart(0xe0, t('JFIF\0')), jpegPart(0xe1, exif), jpegPart(0xe1, t('http://ns.adobe.com/xap/1.0/ secret')), jpegPart(0xe2, t('ICC_PROFILE\0 colours')), jpegPart(0xfe, t('a comment')), jpegPart(0xdb, t('table')), jpegPart(0xda, t('scan')), [1, 2, 0xff, 0, 0xff, 0xd0, 3], [0xff, 0xd9], t('PK glued on'));
  const out = cleanImage(data, 'image/jpeg');
  for (const gone of ['GPS', 'PhoneModel', 'xap', 'comment', 'glued']) assertEquals(has(out, gone), false, gone);
  for (const kept of ['JFIF', 'colours', 'table', 'scan', 'Exif']) assertEquals(has(out, kept), true, kept);
  assertEquals(out!.slice(-9), new Uint8Array([1, 2, 0xff, 0, 0xff, 0xd0, 3, 0xff, 0xd9]));
  assertEquals(cleanImage(out!, 'image/jpeg'), out); // the turn survives a second time
  assertEquals(cleanImage(data.slice(0, 60), 'image/jpeg'), null);
});

Deno.test('PNG and WebP lose their notes too', () => {
  const png = cleanImage(join([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10], pngPart('IHDR', t('head')), pngPart('eXIf', t('GPS')), pngPart('tEXt', t('Author me')), pngPart('IDAT', t('pixels')), pngPart('IEND', t('')), t('glued')), 'image/png');
  assertEquals([has(png, 'GPS'), has(png, 'Author'), has(png, 'glued'), has(png, 'pixels'), has(png, 'IEND')], [false, false, false, true, true]);
  const body = join(webpPart('VP8X', new Uint8Array([0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0])), webpPart('VP8 ', t('pixels')), webpPart('EXIF', t('GPS')), webpPart('XMP ', t('who')));
  const webp = cleanImage(join(t('RIFF'), [(body.length + 4) & 255, 0, 0, 0], t('WEBP'), body), 'image/webp')!;
  assertEquals([has(webp, 'GPS'), has(webp, 'who'), has(webp, 'pixels'), webp[20], webp[4] === webp.length - 8], [false, false, true, 0, true]);
  assertEquals(cleanImage(t('RIFF'), 'image/webp'), null);
});

Deno.test('hidden code in a PDF is found, a plain large scan passes', async () => {
  const pack = async (s: string) => new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const packed = async (s: string, dict = '/Type /ObjStm /Filter /FlateDecode') => join(t(`%PDF-1.5\n1 0 obj << ${dict} >> stream\n`), await pack(s), t('\nendstream endobj\n%%EOF'));
  assertEquals(await isUnsafePdf(await packed('<< /Type /Page >>')), false);
  assertEquals(await isUnsafePdf(await packed('<< /S /JavaScript /JS (app.alert(1)) >>')), true);
  assertEquals(await isUnsafePdf(await packed('<< /Type /Page >>', '/Type /ObjStm /Filter /LZWDecode')), true);
  assertEquals(await isUnsafePdf(t('%PDF-1.4 trailer << /Encrypt 5 0 R >>')), true);
  assertEquals(isActivePdf(t('%PDF-1.4 << /S /J#61vaScript >>')), true);
  assertEquals(isActivePdf(t('%PDF-1.4 << /AA 3 0 R >>')), true);
  assertEquals(await isUnsafePdf(join(t('%PDF-1.4 1 0 obj << /Subtype /Image /Filter /DCTDecode >> stream\n'), t('..../JS ..../AA ....'), t('\nendstream endobj'))), false);
});
