// @vitest-environment node
import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readDump, seal, unseal } from '../../scripts/backup.mjs';

let dir;
const at = (n) => path.join(dir, n);
beforeAll(() => { dir = mkdtempSync(path.join(tmpdir(), 'backup-test-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('encrypted back-up', () => {
  const key = randomBytes(32);
  it('comes back the same, and shows nothing of its content', async () => {
    writeFileSync(at('a'), `name of a customer ${'x'.repeat(200000)}`);
    await seal(at('a'), at('a.backup'), key);
    expect(readFileSync(at('a.backup')).includes('customer')).toBe(false);
    await unseal(at('a.backup'), at('a2'), key);
    expect(readFileSync(at('a2')).equals(readFileSync(at('a')))).toBe(true);
  });
  it('never overwrites an older back-up', async () => { await expect(seal(at('a'), at('a.backup'), key)).rejects.toThrow(/EEXIST/); });
  it('refuses another key, a changed byte, a shorter file and a strange file, and leaves nothing behind', async () => {
    const good = readFileSync(at('a.backup'));
    const changed = Buffer.from(good); changed[5000] ^= 1;
    for (const [bytes, k] of [[good, randomBytes(32)], [changed, key], [good.subarray(0, good.length - 1), key], [Buffer.from('a text that is long enough for the check, but is no back-up'), key], [Buffer.from('x'), key]]) {
      writeFileSync(at('bad'), bytes);
      await expect(unseal(at('bad'), at('out'), k)).rejects.toThrow(/Wrong key|not a back-up/);
      expect(() => readFileSync(at('out'))).toThrow();
    }
  });
  it('counts the rows of a dump and finds the files, with odd characters too', async () => {
    writeFileSync(at('d.sql'), 'SET x = 0;\nCOPY "public"."bookings" ("id", "note") FROM stdin;\n1\tone\\nCOPY\n2\t\\N\n\\.\n\nCOPY "public"."empty" ("id") FROM stdin;\n\\.\nCOPY "storage"."objects" ("id", "bucket_id", "name", "metadata") FROM stdin;\n9\ttickets\tu1/my ticket.pdf\t{"mimetype": "application/pdf"}\n8\tdocs\ta\\\\b\t\\N\n\\.\n');
    expect(await readDump(at('d.sql'))).toEqual({ rows: { '"public"."bookings"': 2, '"public"."empty"': 0, '"storage"."objects"': 2 }, files: [{ bucket: 'tickets', name: 'u1/my ticket.pdf', type: 'application/pdf' }, { bucket: 'docs', name: 'a\\b', type: 'application/octet-stream' }] });
  });
});
