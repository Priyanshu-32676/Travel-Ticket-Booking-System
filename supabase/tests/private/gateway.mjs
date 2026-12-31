// The private test backend: a local Supabase (`npx supabase start`) plus our Edge Functions, behind one address.
//   node supabase/tests/private/gateway.mjs        → http://127.0.0.1:54331
// It refuses anything that is not this computer. Needs the output of `supabase status -o env` in the environment.
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const { API_URL = 'http://127.0.0.1:54321', ANON_KEY, SERVICE_ROLE_KEY } = process.env;
export const PORT = Number(process.env.PRIVATE_PORT || 54331);
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API_URL)) throw new Error('Refusing to run: the private backend must be on this computer');
if (!ANON_KEY || !SERVICE_ROLE_KEY) throw new Error('Set ANON_KEY and SERVICE_ROLE_KEY from `supabase status -o env`');
const dir = path.resolve(import.meta.dirname, '../../functions');
const FUNCTIONS = { upload_ridemate_document: 9801, get_ridemate_doc_signed_url: 9802, clean_ridemate_docs: 9803, ridemate_evidence: 9804 };

const children = Object.entries(FUNCTIONS).map(([name, port]) => spawn('npx', ['-y', 'deno', 'run', `--import-map=${dir}/test_import_map.json`, '--no-lock', '--node-modules-dir=none', '-A', `${dir}/${name}/index.ts`], {
  env: { ...process.env, DENO_NO_PACKAGE_JSON: '1', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: API_URL, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY, EMAIL_SCHEDULER_SECRET: 'private-test-schedule' },
  stdio: ['ignore', 'ignore', 'inherit'],
}));
const stop = () => { children.forEach((c) => c.kill()); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);

http.createServer((req, res) => {
  const fn = /^\/functions\/v1\/([a-z_]+)/.exec(req.url)?.[1];
  const target = fn && FUNCTIONS[fn] ? new URL(`http://127.0.0.1:${FUNCTIONS[fn]}`) : new URL(API_URL);
  const up = http.request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end('{"error":"private backend is not ready"}'); });
  req.pipe(up);
}).listen(PORT, '127.0.0.1', () => console.log(`private backend on http://127.0.0.1:${PORT}`));
