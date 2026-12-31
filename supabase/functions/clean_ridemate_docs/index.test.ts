import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { cleanFiles } from './index.ts';

function fake({ paths = ['m1/rc/a.jpg'], removeError = null as unknown, markError = null as unknown } = {}) {
  const calls: unknown[] = [];
  return {
    calls,
    rpc: (name: string, args?: unknown) => { calls.push([name, args]); return Promise.resolve(name === 'claim_ride_files' ? { data: paths, error: null } : { data: 1, error: markError }); },
    storage: { from: (bucket: string) => ({ remove: (p: string[]) => { calls.push([bucket, p]); return Promise.resolve({ error: removeError }); } }) },
  };
}

Deno.test('deletes exactly the files that the database names, then marks them', async () => {
  const a = fake();
  assertEquals(await cleanFiles(a), { deleted: 1 });
  assertEquals(a.calls, [['claim_ride_files', undefined], ['ridemate-docs', ['m1/rc/a.jpg']], ['mark_ride_files_deleted', { p_paths: ['m1/rc/a.jpg'] }]]);
});
Deno.test('touches nothing when the database names no file, as while the clean-up is off', async () => {
  const a = fake({ paths: [] });
  assertEquals(await cleanFiles(a), { deleted: 0 });
  assertEquals(a.calls.length, 1);
});
Deno.test('a file that could not be deleted is not marked, and the error holds no path', async () => {
  const a = fake({ removeError: { message: 'm1/rc/a.jpg failed' } });
  assertEquals(await cleanFiles(a), { deleted: 0, error: 'The files could not be deleted' });
  assertEquals(a.calls.length, 2);
});
