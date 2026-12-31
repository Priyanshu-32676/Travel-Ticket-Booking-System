// Browser notices without a paid service: the message is encrypted for one browser (RFC 8291) and signed with our own key (RFC 8292).
// Google, Mozilla, Microsoft and Apple carry it, but cannot read it.
const enc = new TextEncoder();
export const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const unb64 = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const P256 = { name: 'ECDH', namedCurve: 'P-256' };

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, length * 8));
}
const jwk = (pub: Uint8Array, d?: string) => ({ kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33, 65)), ...(d ? { d } : {}) });

export async function newPushKeys() {
  const pair = await crypto.subtle.generateKey(P256, true, ['deriveBits']) as CryptoKeyPair;
  const secret = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), private: secret.d! };
}

// own: only the test vector of the standard passes a fixed key and salt.
export async function encryptPush(text: string, p256dh: string, auth: string, own?: { public: string; private: string; salt: string }) {
  const keys = own ?? { ...await newPushKeys(), salt: b64(crypto.getRandomValues(new Uint8Array(16))) };
  const theirs = unb64(p256dh), ours = unb64(keys.public), salt = unb64(keys.salt);
  const secretKey = await crypto.subtle.importKey('jwk', jwk(ours, keys.private), P256, false, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', theirs as BufferSource, P256, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, secretKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16) as BufferSource, 'AES-GCM', false, ['encrypt']);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, key, join(enc.encode(text), new Uint8Array([2])) as BufferSource));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body); // one record of at most 4096 bytes
}

export async function pushAuthorization(endpoint: string, keys: { public: string; private: string }, contact: string, now = Date.now()) {
  const part = (o: unknown) => b64(enc.encode(JSON.stringify(o)));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey('jwk', jwk(unb64(keys.public), keys.private), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${text}.${b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(text))))}, k=${keys.public}`;
}

// The same list as in save_ride_push_device: our server calls no other address.
const SERVICES = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
export type PushDevice = { endpoint: string; p256dh: string; auth: string };
export async function sendPush(device: PushDevice, payload: unknown, keys: { public: string; private: string }, contact: string, options: { ttl: number; urgent: boolean }) {
  if (!SERVICES.test(device.endpoint)) return { result: 'failed', error: 'UNKNOWN_PUSH_SERVICE' };
  const res = await fetch(device.endpoint, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { Authorization: await pushAuthorization(device.endpoint, keys, contact), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(options.ttl), Urgency: options.urgent ? 'high' : 'normal' },
    body: await encryptPush(JSON.stringify(payload), device.p256dh, device.auth) as BodyInit,
  });
  await res.body?.cancel();
  if (res.ok) return { result: 'sent' };
  if (res.status === 404 || res.status === 410) return { result: 'gone' };
  return { result: res.status === 429 || res.status >= 500 ? 'retry' : 'failed', error: `HTTP_${res.status}` };
}
