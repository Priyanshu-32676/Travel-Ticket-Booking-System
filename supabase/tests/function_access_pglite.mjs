// What the website and the Edge Functions read and write has to be granted to their role, column by column.
// A missing grant does not show in tests with a stand-in client: the page just says "forbidden" or leaves a field empty.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);

const root = path.resolve(import.meta.dirname, '../..');
const list = (dir, wanted) => fs.readdirSync(path.join(root, dir), { recursive: true }).filter(wanted).map((f) => path.join(dir, f));
// "a, b:c, other!inner(d, e)" becomes [table, column] pairs.
function columns(table, text) {
  const out = [];
  let word = '';
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (ch === '(') {
      let depth = 1, end = i + 1;
      for (; depth && end < text.length; end++) depth += text[end] === '(' ? 1 : text[end] === ')' ? -1 : 0;
      out.push(...columns(word.trim().split(':').at(-1).split('!')[0], text.slice(i + 1, end - 1)));
      word = ''; i = end - 1;
    } else if (ch === ',' || ch === undefined) {
      if (word.trim()) out.push([table, word.trim().split(':').at(-1)]);
      word = '';
    } else word += ch;
  }
  return out;
}

async function check(role, files, client, least) {
  const needs = new Map();
  const need = (file, table, column, right) => needs.set(`${table}.${column}.${right}`, { file, table, column, right });
  let calls = 0;
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const m of text.matchAll(/\b([\w.()]+)\s*\.from\('(\w+)'\)/g)) {
      if (!client.test(m[1])) continue;
      calls++;
      const table = m[2];
      const rest = text.slice(m.index + m[0].length).split(/;|\bawait\b|\b(?:admin|supabase)\s*\.|\n\s*\n/)[0];
      for (const [, one, two] of rest.matchAll(/\.select\(\s*(?:'([^']*)'|`([^`$]*)`)/g)) for (const [t, c] of columns(table, one ?? two)) need(file, t, c, 'SELECT');
      for (const [, c] of rest.matchAll(/\.(?:eq|in|is|gte|lte|gt|lt|order)\('(\w+)'/g)) need(file, table, c, 'SELECT');
      for (const [, verb] of rest.matchAll(/\.(insert|update|delete|upsert)\(/g)) need(file, table, '*', verb === 'upsert' ? 'INSERT' : verb.toUpperCase());
    }
  }
  // Functions of the database that are called by name.
  const rpcs = new Map();
  for (const file of files) for (const m of fs.readFileSync(path.join(root, file), 'utf8').matchAll(/\b([\w.()]+)\s*\.rpc\('(\w+)'/g)) if (client.test(m[1])) rpcs.set(m[2], file);
  assert.ok(calls >= least, `only ${calls} calls found: the search no longer fits the code`);
  const missing = [];
  for (const { file, table, column, right } of needs.values()) {
    const [sql, params] = column !== '*' ? ['has_column_privilege($1, $2, $3, $4)', [role, `public.${table}`, column, right]]
      : [right === 'INSERT' || right === 'UPDATE' ? 'has_any_column_privilege($1, $2, $3)' : 'has_table_privilege($1, $2, $3)', [role, `public.${table}`, right]];
    const allowed = await db.query(`SELECT ${sql} AS ok`, params).then((r) => r.rows[0].ok, (e) => e.message);
    if (allowed !== true) missing.push(`${file}: ${right} ${table}.${column}${allowed ? ` (${allowed})` : ''}`);
  }
  for (const [name, file] of rpcs) {
    const { rows } = await db.query("SELECT has_function_privilege($1, p.oid, 'EXECUTE') AS ok FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = $2", [role, name]);
    if (!rows.some((r) => r.ok)) missing.push(`${file}: EXECUTE ${name}${rows.length ? '' : ' (does not exist)'}`);
  }
  assert.deepEqual(missing, []);
  console.log(`PASS: ${role} may do all ${needs.size} things that ${calls} calls ask for, and call ${rpcs.size} database functions`);
}
const code = (f) => /\.(ts|jsx?)$/.test(f) && !/\.test\.|(^|\/)test\//.test(f);
await check('service_role', list('supabase/functions', code), /(^|\.)(admin|adminClient|service)$/, 36); // the visitor's own session has its own rules
await check('authenticated', [...list('src', code), ...list('supabase/functions', code)], /^(supabase|userClient|user|client)$/, 30);
