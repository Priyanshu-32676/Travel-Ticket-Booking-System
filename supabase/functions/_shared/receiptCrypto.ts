import { BRAND } from './brand.ts';

export type SigningRecord = {
  id: string; receipt_number: string; document_type: string; verification_token: string;
  verified_reference: string; amount_paise: number | string; currency: string;
  signed_at: string; key_id: string; pdf_hash: string;
};
const encoder = new TextEncoder();
export const decode64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const encode64 = (b: Uint8Array) => btoa(Array.from(b, c => String.fromCharCode(c)).join(''));
export async function sha256(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))), n => n.toString(16).padStart(2, '0')).join('');
}
export function signingPayload(r: SigningRecord) {
  const amount = Number(r.amount_paise);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^[a-f0-9]{64}$/.test(r.pdf_hash)) throw new Error('INVALID_SIGNING_RECORD');
  return encoder.encode(JSON.stringify([1, r.id, r.receipt_number, r.document_type, r.verification_token,
    r.verified_reference, amount, r.currency, new Date(r.signed_at).toISOString(), r.key_id, r.pdf_hash]));
}
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
const signing = { name: 'ECDSA', hash: 'SHA-256' };
export async function verifyRecord(r: SigningRecord, signature: string, spki: string) {
  try {
    const key = await crypto.subtle.importKey('spki', decode64(spki), algorithm, false, ['verify']);
    return await crypto.subtle.verify(signing, key, decode64(signature), signingPayload(r));
  } catch { return false; }
}
export async function loadSigner(privateKey: string, publicKey: string, id: string) {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error('SIGNING_CONFIGURATION_REQUIRED');
  const key = await crypto.subtle.importKey('pkcs8', decode64(privateKey), algorithm, false, ['sign']);
  const probe = encoder.encode(`${BRAND} signing key self-test`);
  const verification = await crypto.subtle.importKey('spki', decode64(publicKey), algorithm, false, ['verify']);
  const signature = await crypto.subtle.sign(signing, key, probe);
  if (!await crypto.subtle.verify(signing, verification, signature, probe)) throw new Error('SIGNING_KEY_MISMATCH');
  return { id, publicKey, sign: async (r: SigningRecord) => encode64(new Uint8Array(await crypto.subtle.sign(signing, key, signingPayload(r)))) };
}
