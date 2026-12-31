// What the Edge Functions read and write with the server key has to be granted to it, column by column.
// A missing grant does not show in tests with a stand-in client: the function just answers "forbidden" or leaves a field empty.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGlite } from '@electric-sql/pglite';
import { BOOTSTRAP, migrations } from './ridemate_bootstrap.mjs';

const db = new PGlite({ extensions: { postgis } });
await db.exec(BOOTSTRAP);
for (const sql of migrations()) await db.exec(sql);

const dir = path.resolve(import.meta.dirname, '../functions');
const files = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
// "a, b:c, other!inner(d, e)" becomes [table, column] pairs.
function columns(table, list) {
  const out = [];
  for (const [, name, inner] of list.matchAll(/([\w!:*]+)\s*(?:\(([^)]*)\))?/g)) {
    if (inner !== undefined) out.push(...columns(name.split(':').at(-1).split('!')[0], inner));
    else out.push([table, name.split(':').at(-1)]);
  }
  return out;
}
const needs = new Map();
const need = (file, table, column, right) => needs.set(`${table}.${column}.${right}`, { file, table, column, right });
let calls = 0;
for (const file of files) {
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  for (const m of text.matchAll(/\b([\w.()]+)\s*\.from\('(\w+)'\)/g)) {
    if (!/(^|\.)(admin|adminClient|service)$/.test(m[1])) continue; // the visitor's own session has its own rules
    calls++;
    const table = m[2];
    const rest = text.slice(m.index + m[0].length).split(/;|\bawait\b|\badmin\s*\.|\n\s*\n/)[0];
    for (const [, list] of rest.matchAll(/\.select\('([^']*)'/g)) for (const [t, c] of columns(table, list)) need(file, t, c, 'SELECT');
    for (const [, c] of rest.matchAll(/\.(?:eq|in|is|gte|lte|gt|lt|order)\('(\w+)'/g)) need(file, table, c, 'SELECT');
    for (const [, verb] of rest.matchAll(/\.(insert|update|delete|upsert)\(/g)) need(file, table, '*', verb === 'upsert' ? 'INSERT' : verb.toUpperCase());
  }
}
assert.ok(calls > 35, `only ${calls} calls found: the search no longer fits the code`);
const missing = [];
for (const { file, table, column, right } of needs.values()) {
  const sql = right === 'DELETE' ? "has_table_privilege('service_role', 'public.' || $1, 'DELETE') AND $2 = '*'"
    : column === '*' && right !== 'SELECT' ? "has_any_column_privilege('service_role', 'public.' || $1, $3) AND $2 = '*'"
      : column === '*' ? "has_table_privilege('service_role', 'public.' || $1, $3) AND $2 = '*'"
        : "has_column_privilege('service_role', 'public.' || $1, $2, $3)";
  const params = right === 'DELETE' ? [table, column] : [table, column, right];
  if (!(await db.query(`SELECT ${sql} AS ok`, params)).rows[0].ok) missing.push(`${file}: ${right} ${table}.${column}`);
}
assert.deepEqual(missing, []);
console.log(`PASS: the server key may do all ${needs.size} things that ${calls} calls in the Edge Functions ask for`);
