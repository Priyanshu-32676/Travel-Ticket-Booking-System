import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { findOrphans } from './reconcile_storage.ts';

Deno.test('findOrphans preserves referenced and recent objects', () => {
  const now = Date.now();
  const old = new Date(now - 48 * 3600 * 1000).toISOString();
  const recent = new Date(now - 1 * 3600 * 1000).toISOString();
  const objs = [
    { name: 'linked.pdf', created_at: old },
    { name: 'orphan_old.pdf', created_at: old },
    { name: 'orphan_recent.pdf', created_at: recent },
  ];
  const refs = new Set(['linked.pdf']);
  assertEquals(findOrphans(objs, refs, 24, now), ['orphan_old.pdf']);
});
