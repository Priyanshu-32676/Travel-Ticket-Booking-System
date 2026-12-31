// Seals single values with AES-256-GCM (Web Crypto): a new random 96-bit nonce every time, and the key version written in front.
// `about` says whose value it is (for example "upi:<user id>"). It is not secret, but it is part of the check: a sealed value that is
// copied to another person cannot be opened. There is no way back to plain text: without a key everything here throws.
export type Keys = { keys: Record<string, string>; lookup: string };
const FORM = /^enc:v(\d{1,4}):([A-Za-z0-9_-]{16}):([A-Za-z0-9_-]{24,700})$/;
const text = new TextEncoder();
const toText = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function aes(keys: Keys, version: string, use: 'encrypt' | 'decrypt') {
  const raw = toBytes(keys.keys?.[version] ?? '');
  if (raw.length !== 32) throw new Error('KEY_NOT_CONFIGURED');
  return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
}
export const currentVersion = (keys: Keys) => Math.max(0, ...Object.keys(keys.keys ?? {}).map(Number));
export const isSealed = (value: unknown): value is string => typeof value === 'string' && FORM.test(value);

export async function seal(keys: Keys, value: string, about: string): Promise<string> {
  const version = String(currentVersion(keys));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(about) }, await aes(keys, version, 'encrypt'), text.encode(value));
  return `enc:v${version}:${toText(iv)}:${toText(new Uint8Array(out))}`;
}
export async function unseal(keys: Keys, sealed: string, about: string): Promise<string> {
  const m = FORM.exec(sealed);
  if (!m) throw new Error('NOT_SEALED');
  const key = await aes(keys, m[1], 'decrypt');
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(m[2]), additionalData: text.encode(about) }, key, toBytes(m[3])).catch(() => { throw new Error('CANNOT_BE_OPENED'); });
  return new TextDecoder().decode(out);
}
// The same number always gives the same mark, so the database can see that it was used twice without knowing it.
export async function lookupMark(keys: Keys, value: string): Promise<string> {
  const raw = toBytes(keys.lookup ?? '');
  if (raw.length !== 32) throw new Error('KEY_NOT_CONFIGURED');
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, text.encode(value))), (b) => b.toString(16).padStart(2, '0')).join('');
}
// deno-lint-ignore no-explicit-any
export async function loadKeys(admin: any): Promise<Keys> {
  const { data, error } = await admin.rpc('get_ride_data_keys');
  if (error || !data?.keys || !data.lookup) throw new Error('KEY_NOT_CONFIGURED');
  return data;
}

export const UPI = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$/;
export const upiHint = (upi: string) => `${upi.slice(0, 2)}•••@${upi.split('@')[1]}`;
export const plainNumber = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const numberHint = (n: string) => `•••${n.slice(-4)}`;
