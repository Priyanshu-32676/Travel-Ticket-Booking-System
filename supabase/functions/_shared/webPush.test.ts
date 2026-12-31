import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { b64, encryptPush, newPushKeys, pushAuthorization, sendPush, unb64 } from './webPush.ts';

Deno.test('encrypts exactly like the example of the standard (RFC 8291, appendix A)', async () => {
  const body = await encryptPush('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { public: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', private: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' });
  assertEquals(b64(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
Deno.test('signs with our key, for one push service and at most a day', async () => {
  const keys = await newPushKeys();
  const [, token, k] = (await pushAuthorization('https://fcm.googleapis.com/fcm/send/x', keys, 'https://site.test', 0)).match(/^vapid t=(.+), k=(.+)$/)!;
  const [head, claims, signature] = token.split('.');
  assertEquals(JSON.parse(new TextDecoder().decode(unb64(claims))), { aud: 'https://fcm.googleapis.com', exp: 43200, sub: 'https://site.test' });
  const key = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assertEquals(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(signature), new TextEncoder().encode(`${head}.${claims}`)), true);
});
Deno.test('calls only known push services, and knows a browser that has gone', async () => {
  const keys = await newPushKeys(), browser = await newPushKeys(), calls: string[] = [], real = globalThis.fetch;
  let status = 201;
  globalThis.fetch = (url) => { calls.push(String(url)); return Promise.resolve(new Response(null, { status })); };
  const send = (endpoint: string) => sendPush({ endpoint, p256dh: browser.public, auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { title: 'x' }, keys, 'https://site.test', { ttl: 60, urgent: false }).then((r) => r.result);
  try {
    assertEquals([await send('https://evil.test/x'), await send('https://fcm.googleapis.com.evil.test/x'), calls.length], ['failed', 'failed', 0]);
    assertEquals(await send('https://fcm.googleapis.com/fcm/send/x'), 'sent');
    for (const [code, result] of [[410, 'gone'], [404, 'gone'], [429, 'retry'], [503, 'retry'], [400, 'failed']] as const) { status = code; assertEquals(await send('https://web.push.apple.com/x'), result); }
  } finally { globalThis.fetch = real; }
});
