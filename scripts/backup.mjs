// Encrypted back-up of the whole project data: accounts, bookings, payments, messages and uploaded files. Guide: docs/ridemate/RECOVERY.md
//   node scripts/backup.mjs key                      makes the key. Once. It belongs into a password manager, never next to a back-up.
//   node scripts/backup.mjs make <folder>            makes one encrypted file in <folder>
//   node scripts/backup.mjs check <file>             opens it, compares every part with its fingerprint, and removes the opened copy
//   node scripts/backup.mjs open <file> <new folder> opens it and leaves the parts there
//   node scripts/backup.mjs restore <opened folder>  loads it into a NEW project. The project it came from is refused.
// Needs Node 22 and Docker. Asks for the secrets and shows none. Automatic use: BACKUP_KEY, BACKUP_DB_URL, BACKUP_API_URL, BACKUP_SERVICE_KEY.
// Encryption: AES-256-GCM of Node's OpenSSL. Not in the file: the keys of the Vault and the secrets of the functions. They have their own place.
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAGIC = Buffer.from('YATRABK1');
const HEAD = MAGIC.length + 12;
const stop = (text) => { throw new Error(text); };

function askHidden(label) {
  if (!process.stdin.isTTY) stop(`${label}: no answer possible here`);
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: new Transform({ transform: (c, e, next) => next() }), terminal: true });
    process.stdout.write(`${label} (nothing is shown while you paste): `);
    rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); done(answer.trim()); });
  });
}
const secret = async (name, label) => process.env[name] || askHidden(label);
async function backupKey() {
  const key = Buffer.from(await secret('BACKUP_KEY', 'Back-up key'), 'base64url');
  return key.length === 32 ? key : stop('This is not a back-up key. It has 43 characters.');
}
async function sha256(file) { const h = createHash('sha256'); await pipeline(createReadStream(file), h); return h.digest('hex'); }
function run(command, args, options = {}) {
  const { status, error, stderr } = spawnSync(command, args, { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26, ...options });
  // The address of the database holds its password, so it never reaches the screen.
  if (error || status !== 0) stop(`${command} did not work: ${(error?.message ?? stderr ?? '').replace(/postgres(ql)?:\/\/\S+/g, '[database address]').trim().slice(-600)}`);
}
// A folder that is removed whatever happens, because it holds personal data in the clear.
async function inPrivateFolder(work) {
  const dir = mkdtempSync(path.join(tmpdir(), 'yatra-'));
  const clear = () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  const interrupted = () => { clear(); process.exit(130); };
  process.once('SIGINT', interrupted); process.once('SIGTERM', interrupted);
  try { return await work(dir); } finally { clear(); process.off('SIGINT', interrupted); process.off('SIGTERM', interrupted); }
}

export async function seal(from, to, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(MAGIC);
  const out = createWriteStream(to, { flags: 'wx', mode: 0o600 });
  out.write(Buffer.concat([MAGIC, nonce]));
  await pipeline(createReadStream(from), cipher, new Transform({ transform: (c, e, next) => next(null, c), flush(next) { this.push(cipher.getAuthTag()); next(); } }), out);
}
// The result counts only when this returns: the proof that nothing was changed comes at the end of the file.
export async function unseal(from, to, key) {
  const size = statSync(from).size;
  if (size < HEAD + 16) stop('This is not a back-up.');
  const [head, tag, fd] = [Buffer.alloc(HEAD), Buffer.alloc(16), openSync(from)];
  readSync(fd, head, 0, HEAD, 0); readSync(fd, tag, 0, 16, size - 16); closeSync(fd);
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) stop('This is not a back-up.');
  const decipher = createDecipheriv('aes-256-gcm', key, head.subarray(MAGIC.length)).setAAD(MAGIC).setAuthTag(tag);
  try { await pipeline(createReadStream(from, { start: HEAD, end: size - 17 }), decipher, createWriteStream(to, { mode: 0o600 })); } catch { rmSync(to, { force: true }); stop('Wrong key, or the file was damaged or changed.'); }
}

// Reads a dump line by line, because it can be larger than one text can be. COPY "public"."bookings" ("id", …) FROM stdin; … \.
const plain = (v) => (v === '\\N' ? null : v.replace(/\\([\\tnr])/g, (_, c) => ({ '\\': '\\', t: '\t', n: '\n', r: '\r' })[c]));
export async function readDump(file) {
  const [rows, files] = [{}, []];
  let table = null; let columns = [];
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    if (table === null) {
      const m = line.match(/^COPY ("[^"]+"\."[^"]+") \(([^)]*)\) FROM stdin;$/);
      if (m) { table = m[1]; columns = m[2].split(', ').map((c) => c.replaceAll('"', '')); rows[table] = 0; }
    } else if (line === '\\.') table = null;
    else {
      rows[table] += 1;
      if (table === '"storage"."objects"') {
        const at = (column) => plain(line.split('\t')[columns.indexOf(column)]);
        files.push({ bucket: at('bucket_id'), name: at('name'), type: JSON.parse(at('metadata') ?? '{}').mimetype ?? 'application/octet-stream' });
      }
    }
  }
  return { rows, files };
}
const headers = (key) => ({ apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }) });
const objectUrl = (api, f) => `${api}/storage/v1/object/${encodeURIComponent(f.bucket)}/${f.name.split('/').map(encodeURIComponent).join('/')}`;
const projectOf = (db) => new URL(db).username.split('.')[1] ?? null; // postgres.<project> at the pooler
async function target(what) {
  const db = await secret('BACKUP_DB_URL', `Database address of ${what} (Supabase > Connect > Session pooler, with the password)`);
  if (!/^postgres(ql)?:\/\//.test(db)) stop('A database address starts with postgresql://');
  const project = projectOf(db);
  const api = (process.env.BACKUP_API_URL || (project ? `https://${project}.supabase.co` : stop('Set BACKUP_API_URL as well'))).replace(/\/$/, '');
  return { db, api, source: project ?? `${new URL(db).host}${new URL(db).pathname}`, service: await secret('BACKUP_SERVICE_KEY', 'Service role key (Supabase > Settings > API keys)') };
}
async function inBatches(list, work) { for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map((x, n) => work(x, i + n))); }

// Open sign-ins are left out on purpose: a stolen back-up must not open an account.
const NOT_NEEDED = ['sessions', 'refresh_tokens', 'mfa_amr_claims', 'mfa_challenges', 'one_time_tokens', 'flow_state', 'audit_log_entries'].map((t) => `auth.${t}`);

async function make(folder) {
  if (!folder || !existsSync(folder)) stop('Name a folder that exists, for example an encrypted USB stick.');
  if (existsSync(path.join(folder, '.git')) || path.resolve(folder).startsWith(process.cwd())) stop('Not inside the project folder: a back-up must never reach GitHub.');
  const key = await backupKey();
  const from = await target('the running project');
  return inPrivateFolder(async (dir) => {
    const parts = path.join(dir, 'parts');
    mkdirSync(path.join(parts, 'files'), { recursive: true });
    const dump = (file, ...args) => run('npx', ['--yes', 'supabase', 'db', 'dump', '--db-url', `"${from.db}"`, ...args, '-f', `"${path.join(parts, file)}"`], { shell: true });
    console.log('1 of 4: database'); dump('roles.sql', '--role-only'); dump('schema.sql'); dump('data.sql', '--data-only', '--use-copy', ...NOT_NEEDED.flatMap((t) => ['-x', t]));
    const { rows, files } = await readDump(path.join(parts, 'data.sql'));
    if (Object.keys(rows).some((t) => t.startsWith('"vault"'))) stop('The dump holds the Vault. It must not be in a back-up.');
    console.log(`2 of 4: ${files.length} uploaded files`);
    const missing = [];
    await inBatches(files, async (f, i) => {
      const answer = await fetch(objectUrl(from.api, f), { headers: headers(from.service) });
      if (!answer.ok) { missing.push(i); return; }
      writeFileSync(path.join(parts, 'files', String(i)), Buffer.from(await answer.arrayBuffer()));
    });
    if (missing.length > files.length / 2) stop(`${missing.length} of ${files.length} files could not be read. Is the service role key right?`);
    const names = ['roles.sql', 'schema.sql', 'data.sql', ...files.map((f, i) => `files/${i}`).filter((f, i) => !missing.includes(i))];
    const manifest = { made_at: new Date().toISOString(), source: from.source, rows, files, missing,
      sha256: Object.fromEntries(await Promise.all(names.map(async (n) => [n, await sha256(path.join(parts, n))]))) };
    writeFileSync(path.join(parts, 'manifest.json'), JSON.stringify(manifest));
    console.log('3 of 4: encryption');
    run('tar', ['-czf', path.join(dir, 'all.tar.gz'), '-C', parts, '.']);
    const out = path.join(folder, `yatrasetu-${manifest.made_at.slice(0, 16).replace(/[:T]/g, '-')}.backup`);
    await seal(path.join(dir, 'all.tar.gz'), out, key);
    console.log('4 of 4: reading it back');
    await opened(out, key, path.join(dir, 'again'));
    const print = await sha256(out);
    console.log(`\nDone: ${out}\n${(statSync(out).size / 1048576).toFixed(1)} MB, ${Object.keys(manifest.rows).length} tables, ${files.length - missing.length} files${missing.length ? `, ${missing.length} files are named in the database but were not in the storage` : ''}\nFingerprint for System health: ${print}`);
    return out;
  });
}

async function opened(file, key, to) {
  mkdirSync(to, { recursive: true });
  if (readdirSync(to).length) stop('Name a new or empty folder.');
  const tar = path.join(to, 'all.tar.gz');
  await unseal(file, tar, key);
  run('tar', ['-xzf', tar, '-C', to]);
  rmSync(tar);
  return verified(to);
}
async function verified(folder) {
  const manifest = JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  for (const [name, print] of Object.entries(manifest.sha256)) if (await sha256(path.join(folder, name)) !== print) stop(`This part is damaged: ${name}`);
  return manifest;
}

async function psql(db, ...parts) { // parts: texts and { file }, sent one after the other
  const args = [db, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
  const local = spawnSync('psql', ['--version']).status === 0;
  const child = spawn(local ? 'psql' : 'docker', local ? args : ['run', '--rm', '-i', '--network', 'host', 'postgres:17-alpine', 'psql', ...args]);
  let [out, err] = ['', ''];
  child.stdout.on('data', (c) => { out += c; }); child.stderr.on('data', (c) => { err += c; });
  child.stdin.on('error', () => {}); // it stopped reading after an error; the error itself is told below
  const ended = new Promise((done) => { child.on('close', done); child.on('error', (e) => { err += e.message; done(1); }); });
  const send = async function* () { for (const p of parts) { if (typeof p === 'string') yield p; else yield* createReadStream(p.file); } };
  await pipeline(send, child.stdin).catch(() => {});
  if (await ended !== 0) stop(`The database refused: ${err.replace(/postgres(ql)?:\/\/\S+/g, '[database address]').slice(0, 600)}`);
  return out.trim();
}
async function restore(folder) {
  const manifest = await verified(folder);
  const to = await target('the NEW project');
  if (to.source === manifest.source || to.api.includes(manifest.source)) stop('This is the project the back-up came from. A back-up is only loaded into a new, empty project.');
  if (await psql(to.db, 'SELECT count(*) FROM auth.users') !== '0') stop('There are accounts in this project. A back-up is only loaded into a new, empty project.');
  const known = new Set((await psql(to.db, "SELECT format('%I.%I', schemaname, tablename) FROM pg_tables")).split('\n').map((t) => t.replaceAll('"', '')));
  const lost = Object.keys(manifest.rows).filter((t) => !known.has(t.replaceAll('"', '')));
  if (lost.length) stop(`Run all migrations first. These tables are missing: ${lost.slice(0, 5).join(', ')}`);
  console.log('1 of 3: database');
  const tables = Object.keys(manifest.rows);
  await psql(to.db, `BEGIN; SET session_replication_role = replica;\n${tables.map((t) => `TRUNCATE ${t} CASCADE;`).join('\n')}\n`, { file: path.join(folder, 'data.sql') }, '\nCOMMIT;');
  console.log('2 of 3: files');
  await inBatches(manifest.files, async (f, i) => {
    if (manifest.missing.includes(i)) return;
    const answer = await fetch(objectUrl(to.api, f), { method: 'POST', headers: { ...headers(to.service), 'x-upsert': 'true', 'content-type': f.type }, body: readFileSync(path.join(folder, 'files', String(i))) });
    if (!answer.ok) stop(`A file of ${f.bucket} was refused (${answer.status}).`);
  });
  console.log('3 of 3: comparing');
  const now = Object.fromEntries((await psql(to.db, tables.map((t) => `SELECT '${t}', count(*) FROM ${t}`).join(' UNION ALL '))).split('\n').map((l) => l.split('|')));
  const wrong = tables.filter((t) => Number(now[t]) !== manifest.rows[t]);
  if (wrong.length) stop(`Different number of rows: ${wrong.map((t) => `${t} ${now[t]} instead of ${manifest.rows[t]}`).join(', ')}`);
  await inBatches(manifest.files, async (f, i) => {
    if (manifest.missing.includes(i)) return;
    const body = Buffer.from(await (await fetch(objectUrl(to.api, f), { headers: headers(to.service) })).arrayBuffer());
    if (createHash('sha256').update(body).digest('hex') !== manifest.sha256[`files/${i}`]) stop('A file is different after loading.');
  });
  console.log(`Done: ${tables.length} tables with the same number of rows, ${manifest.files.length - manifest.missing.length} files with the same fingerprint. Next: step 4 of the guide (Vault keys and secrets).`);
}

const COMMANDS = {
  key: async () => console.log(`${randomBytes(32).toString('base64url')}\nSave it in a password manager now. Without it no back-up can ever be opened again. Never keep it next to a back-up.`),
  make: (folder) => make(folder),
  check: async (file) => { const key = await backupKey(); await inPrivateFolder(async (dir) => { const m = await opened(file, key, path.join(dir, 'x')); console.log(`In order. Made ${m.made_at}, ${Object.values(m.rows).reduce((a, n) => a + n, 0)} rows in ${Object.keys(m.rows).length} tables, ${m.files.length - m.missing.length} files.`); }); },
  open: async (file, folder) => { if (!folder) stop('Name a new folder.'); await opened(file, await backupKey(), folder); console.log(`Opened in ${folder}. It holds personal data in the clear: delete the folder afterwards.`); },
  restore: (folder) => restore(folder),
};
if (import.meta.main ?? process.argv[1]?.endsWith('backup.mjs')) {
  const [command, ...args] = process.argv.slice(2);
  try { await (COMMANDS[command] ?? (() => stop('Say one of: key, make, check, open, restore. The guide is docs/ridemate/RECOVERY.md')))(...args); } catch (e) { console.error(`Stopped: ${e.message}`); process.exitCode = 1; }
}
