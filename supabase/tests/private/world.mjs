// Shared by the private journeys: accounts, specimen documents and direct checks. Only for the backend on this computer.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { DECLARATIONS, POLICY_VERSION } from '../../../src/content/ridemate/version.js';
import { LEGAL_BASIS } from '../ridemate_bootstrap.mjs';

const { ANON_KEY, SERVICE_ROLE_KEY, DB_URL, API_URL = 'http://127.0.0.1:54321', GATEWAY = 'http://127.0.0.1:54331' } = process.env;
for (const u of [API_URL, GATEWAY, DB_URL]) if (!/(\/\/|@)(127\.0\.0\.1|localhost):\d+/.test(u || '')) throw new Error('Refusing to run: only a backend on this computer');
export { GATEWAY, ANON_KEY };
export const admin = createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
export const sql = (q) => execFileSync('psql', [DB_URL, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
export const legalBasis = () => sql(LEGAL_BASIS); // only here, so that rides can be opened for the test
export const accept = (who, context, subject = null) => who.rpc('accept_ride_policies', { p_context: context, p_version: POLICY_VERSION, p_declarations: DECLARATIONS[context], p_subject_id: subject });
// Ticks one point after the other, as a person does. Nothing may be ticked before.
export async function tick(box) {
  await box.getByRole('checkbox').first().waitFor();
  for (const c of await box.getByRole('checkbox').all()) { if (await c.isChecked()) throw new Error('A point was already ticked'); await c.check(); }
}
export const run = randomUUID().slice(0, 6);
export const PASSWORD = `Private-${randomUUID()}`;

// A real account with a real password sign-in. Every name says that it is a test.
export async function person(name, role = 'customer') {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${run}@private-test.example`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name, phone: `90000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}` } });
  if (error) throw error;
  const id = data.user.id;
  sql(`UPDATE public.profiles SET full_name = '${name}', phone = '90000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}' WHERE id = '${id}'`);
  if (role !== 'customer') sql(`INSERT INTO public.user_roles (user_id, role) VALUES ('${id}', 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'`);
  if (role === 'reviewer') sql(`INSERT INTO public.ride_reviewers (user_id, is_super_admin) VALUES ('${id}', true)`);
  const client = createClient(GATEWAY, ANON_KEY, { auth: { persistSession: false } });
  const signedIn = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  return { id, email, name, client, rpc: async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; } };
}

// Pictures and scans that nobody could mistake for a real document.
export async function specimens() {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 860, height: 540 } });
  const card = (title, lines) => `<body style="margin:0;font:22px sans-serif;background:#fdf6e3"><div style="padding:36px"><b style="font-size:30px">${title}</b>
    <p style="color:#b00;font-size:34px;letter-spacing:6px">SPECIMEN - TEST ONLY - NOT A REAL DOCUMENT</p>${lines.map((l) => `<p>${l}</p>`).join('')}<p style="color:#999">${randomUUID()}</p></div></body>`;
  return {
    photo: async (title, ...lines) => { await page.setContent(card(title, lines)); return { bytes: await page.screenshot({ type: 'jpeg', quality: 80 }), name: 'specimen.jpg', type: 'image/jpeg' }; },
    scan: async (title, ...lines) => { await page.setContent(card(title, lines)); return { bytes: await page.pdf({ width: '860px', height: '540px' }), name: 'specimen.pdf', type: 'application/pdf' }; },
    close: () => browser.close(),
  };
}

export async function upload(who, details, file) {
  const form = new FormData();
  for (const [k, v] of Object.entries(details)) if (v !== null && v !== undefined) form.set(k, String(v));
  form.set('file', new Blob([file.bytes], { type: file.type }), file.name);
  const { data: { session } } = await who.client.auth.getSession();
  const res = await fetch(`${GATEWAY}/functions/v1/upload_ridemate_document`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: ANON_KEY }, body: form });
  return { status: res.status, body: await res.json() };
}
export async function preview(who, documentId) {
  const { data: { session } } = await who.client.auth.getSession();
  const res = await fetch(`${GATEWAY}/functions/v1/get_ridemate_doc_signed_url`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ document_id: documentId }) });
  return { status: res.status, body: await res.json() };
}
export const day = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
export async function cleanup(people) {
  for (const p of people) {
    for (const o of sql(`SELECT name FROM storage.objects WHERE bucket_id = 'ridemate-docs' AND name LIKE '${p.id}/%'`).split('\n').filter(Boolean)) await admin.storage.from('ridemate-docs').remove([o]);
  }
}
