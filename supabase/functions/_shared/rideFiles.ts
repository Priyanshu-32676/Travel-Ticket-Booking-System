export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const PHOTO_ONLY = ['vehicle_photo', 'profile_photo'];

// The type is read from the file itself. The name and the type the browser reports are not trusted.
export function detectRideDocMime(bytes: Uint8Array, category: string): string | null {
  if (bytes.length < 4) return null;
  const at = (i: number, ...want: number[]) => want.every((b, k) => bytes[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (!PHOTO_ONLY.includes(category) && at(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  return null;
}

// A PDF that can run something or open other files is not a scan of a document. A name may be written with escapes ("/J#53").
const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
export function isActivePdf(bytes: Uint8Array): boolean {
  const names = latin(bytes).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  if (/\/(JavaScript|Launch|EmbeddedFiles?|RichMedia|OpenAction|XFA|SubmitForm|ImportData)\b/.test(names)) return true;
  // The short names turn up by chance inside a large scanned picture, so they count only outside of the packed parts.
  return /\/(JS|AA)\b/.test(names.replace(/>>\s*stream\r?\n[\s\S]*?endstream/g, '>>'));
}
async function unpack(packed: Uint8Array, room: number): Promise<Uint8Array | null> {
  const out: Uint8Array[] = [];
  try {
    const reader = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) { out.push(r.value); room -= r.value.length; if (room < 0) return null; }
  } catch { return null; }
  return join(out);
}
// The same names can also hide inside compressed object streams, and behind a password.
export async function isUnsafePdf(bytes: Uint8Array): Promise<boolean> {
  if (isActivePdf(bytes)) return true;
  const all = latin(bytes);
  if (/\/Encrypt\b/.test(all)) return true;
  let room = 30 * 1024 * 1024; // against a small file that unpacks to gigabytes
  for (let at = all.indexOf('stream'); at >= 0; at = all.indexOf('stream', at + 6)) {
    if (all.startsWith('end', at - 3)) continue;
    const head = all.slice(all.lastIndexOf('obj', at), at);
    if (!/\/ObjStm\b/.test(head.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))))) continue;
    if (!/\/FlateDecode\b/.test(head) || /\/(ASCIIHex|ASCII85|LZW|RunLength|Crypt)\w*/.test(head)) return true;
    const from = at + 6 + (all[at + 6] === '\r' ? 2 : 1), to = all.indexOf('endstream', from);
    if (to < 0) return true;
    const end = to - (all.endsWith('\r\n', to) ? 2 : /[\r\n]/.test(all[to - 1]) ? 1 : 0);
    const open = await unpack(bytes.slice(from, end), room) ?? await unpack(bytes.slice(from, to), room);
    if (!open || isActivePdf(open)) return true; // what cannot be read is not trusted
    room -= open.length;
  }
  return false;
}

// Photos carry where and when they were taken and with which phone. Only the picture itself is kept, with its turn and its colours.
// null: this is not a whole picture, although it begins like one. Anything glued to the end is dropped too.
export function cleanImage(b: Uint8Array, mime: string): Uint8Array | null {
  try { return mime === 'image/jpeg' ? cleanJpeg(b) : mime === 'image/png' ? cleanPng(b) : mime === 'image/webp' ? cleanWebp(b) : b; } catch { return null; }
}
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const word = (b: Uint8Array, at: number, n: number) => latin(b.subarray(at, at + n));

function turnOf(exif: Uint8Array): number { // the Orientation tag, 1 to 8
  const v = new DataView(exif.buffer, exif.byteOffset, exif.byteLength), little = word(exif, 0, 2) === 'II';
  const dir = v.getUint32(4, little), n = v.getUint16(dir, little);
  for (let i = 0; i < n; i += 1) if (v.getUint16(dir + 2 + i * 12, little) === 0x0112) return v.getUint16(dir + 10 + i * 12, little);
  return 1;
}
function cleanJpeg(b: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let at = 2, turn = 1, seen = false;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return null;
    const kind = b[at + 1];
    if (kind === 0xff) { at += 1; continue; }
    if (kind === 0xd9) {
      if (!seen) return null;
      const exif = turn > 1 && turn < 9 ? [new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0])] : [];
      return join([keep[0], ...exif, ...keep.slice(1), b.subarray(at, at + 2)]);
    }
    const size = (b[at + 2] << 8) | b[at + 3];
    if (size < 2 || at + 2 + size > b.length) return null;
    let end = at + 2 + size;
    if (kind === 0xda) { // the picture data runs until the next real marker
      seen = true;
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && b[end + 1] !== 0xff && (b[end + 1] < 0xd0 || b[end + 1] > 0xd7))) end += 1;
    }
    const app = kind >= 0xe0 && kind <= 0xef;
    if (kind === 0xe1 && word(b, at + 4, 4) === 'Exif') { try { turn = turnOf(b.subarray(at + 10, end)); } catch { /* unreadable: no turn */ } }
    if ((!app && kind !== 0xfe) || kind === 0xe0 || kind === 0xee || (kind === 0xe2 && word(b, at + 4, 11) === 'ICC_PROFILE')) keep.push(b.subarray(at, end));
    at = end;
  }
  return null;
}
function cleanPng(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), keep = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + v.getUint32(at), name = word(b, at + 4, 4);
    if (end > b.length) return null;
    if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(name)) keep.push(b.subarray(at, end));
    if (name === 'IEND') return join(keep);
    at = end;
  }
  return null;
}
function cleanWebp(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), keep: Uint8Array[] = [];
  const total = Math.min(b.length, 8 + v.getUint32(4, true));
  for (let at = 12; at + 8 <= total;) {
    const size = v.getUint32(at + 4, true), end = at + 8 + size + (size % 2), name = word(b, at, 4);
    if (at + 8 + size > b.length) return null;
    const part = b.slice(at, end);
    if (name === 'VP8X') part[8] &= ~0x0c; // no EXIF, no XMP
    if (!['EXIF', 'XMP '].includes(name)) keep.push(part);
    at = end;
  }
  if (!keep.length) return null;
  const body = join(keep), head = b.slice(0, 12);
  new DataView(head.buffer).setUint32(4, body.length + 4, true);
  return join([head, body]);
}

// Database errors look like "CODE: text for the member". Anything else is not shown.
export function plainError(message: string | undefined): string {
  const m = /^[A-Z_]+: (.+)$/.exec(message ?? '');
  return m ? m[1] : 'This document could not be saved. Please try again.';
}
