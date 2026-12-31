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

// A PDF that can run something or open other files is not a scan of a document.
export function isActivePdf(bytes: Uint8Array): boolean {
  return /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|OpenAction|AA)\b/.test(new TextDecoder('latin1').decode(bytes));
}

// Database errors look like "CODE: text for the member". Anything else is not shown.
export function plainError(message: string | undefined): string {
  const m = /^[A-Z_]+: (.+)$/.exec(message ?? '');
  return m ? m[1] : 'This document could not be saved. Please try again.';
}
