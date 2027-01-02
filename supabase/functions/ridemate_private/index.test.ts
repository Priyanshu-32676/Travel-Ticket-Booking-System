import { assert, assertEquals, assertNotEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { type Keys, isSealed, lookupMark, numberHint, plainNumber, seal, unseal, upiHint } from '../_shared/seal.ts';
import { sealAll } from './index.ts';

const key = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const one: Keys = { keys: { '1': key() }, lookup: key() };

Deno.test('a sealed value opens only with its key, for its owner and unchanged', async () => {
  const a = await seal(one, 'dev@okbank', 'upi:a'), b = await seal(one, 'dev@okbank', 'upi:a');
  assert(isSealed(a) && a.startsWith('enc:v1:') && !a.includes('okbank'));
  assertNotEquals(a, b); // a new nonce every time
  assertEquals(await unseal(one, a, 'upi:a'), 'dev@okbank');
  await assertRejects(() => unseal(one, a, 'upi:b'), Error, 'CANNOT_BE_OPENED');
  await assertRejects(() => unseal({ ...one, keys: { '1': key() } }, a, 'upi:a'), Error, 'CANNOT_BE_OPENED');
  // Not the last letter: some of its bits stand for nothing, so the value could stay the same.
  await assertRejects(() => unseal(one, a.slice(0, -5) + (a.at(-5) === 'A' ? 'B' : 'A') + a.slice(-4), 'upi:a'), Error);
  await assertRejects(() => unseal(one, 'dev@okbank', 'upi:a'), Error, 'NOT_SEALED');
});

Deno.test('without a key nothing is sealed, and never plain text comes back', async () => {
  for (const keys of [{}, { '1': '' }, { '1': btoa('short') }]) await assertRejects(() => seal({ keys: keys as Record<string, string>, lookup: '' }, 'x', 'y'), Error, 'KEY_NOT_CONFIGURED');
  await assertRejects(() => lookupMark({ keys: {}, lookup: '' }, 'x'), Error, 'KEY_NOT_CONFIGURED');
});

Deno.test('hints and marks', async () => {
  assertEquals([upiHint('dev.kumar@okbank'), numberHint(plainNumber(' ap39 2011-0012345 '))], ['de•••@okbank', '•••2345']);
  assertEquals(await lookupMark(one, 'AP3920110012345'), await lookupMark(one, 'AP3920110012345'));
  assertNotEquals(await lookupMark(one, 'AP3920110012345'), await lookupMark(one, 'AP3920110012346'));
});

Deno.test('old plain values are sealed, a new key takes over, and one bad value stops nothing', async () => {
  const table = new Map<string, string>([['a', 'dev@okbank'], ['b', 'ravi@upi'], ['c', 'enc:v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAA']]);
  const admin = { rpc: async (name: string, p: Record<string, string>) => {
    await Promise.resolve();
    if (name === 'list_ride_unsealed') return { data: [...table].filter(([, v]) => !v.startsWith(`enc:v${p.p_current}:`)).map(([id, value]) => ({ kind: 'upi', id, owner: id, value })), error: null };
    if (table.get(p.p_id) !== p.p_old) return { data: false, error: null };
    table.set(p.p_id, p.p_new); return { data: true, error: null };
  } };
  assertEquals(await sealAll(admin, one), { sealed: 2, failed: 0 });
  assertEquals(await unseal(one, table.get('a')!, 'upi:a'), 'dev@okbank');
  const two: Keys = { ...one, keys: { ...one.keys, '2': key() } };
  assertEquals(await sealAll(admin, two), { sealed: 2, failed: 1 });
  assert(table.get('b')!.startsWith('enc:v2:'));
  assertEquals(await unseal(two, table.get('b')!, 'upi:b'), 'ravi@upi');
});
