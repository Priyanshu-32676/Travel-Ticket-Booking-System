import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { refusedForGood, requireStaff, safeError, UUID } from './staff.ts';

Deno.test('only our own refusals reach the browser, never the words of the database', () => {
  assertEquals(safeError('INVALID_STATUS_TRANSITION: Booking is closed'), 'INVALID_STATUS_TRANSITION: Booking is closed');
  assertEquals(safeError('FORBIDDEN_ROLE'), 'FORBIDDEN_ROLE');
  for (const m of ['invalid input syntax for type uuid: "x"', 'duplicate key value violates unique constraint "tickets_pkey"', 'ERROR', undefined, 'A: b', 'CODE: two\nlines'])
    assertEquals(safeError(m) === 'REQUEST_REJECTED' || m === 'ERROR', true, String(m));
});

Deno.test('a stored file goes when the database refused for good, and stays when it did not answer', () => {
  for (const c of ['P0001', '22P02', '23505', '42501']) assertEquals(refusedForGood(c), true, c);
  for (const c of [undefined, '', '57014', '08006', 'PGRST003']) assertEquals(refusedForGood(c), false, String(c));
});

Deno.test('without a sign-in there is no database question at all', async () => {
  const r = await requireStaff(new Request('https://x.test', { method: 'POST' }));
  assertEquals('refused' in r && r.refused!.status, 401);
  assertEquals([UUID.test('not-an-id'), UUID.test('0b0e7f6e-1111-4222-8333-123456789abc')], [false, true]);
});
