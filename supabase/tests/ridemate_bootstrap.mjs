// The parts of a Supabase project that the migrations expect to find already in place.
import { AUTH_STUB } from './auth_stub.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const BOOTSTRAP = `
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ, raw_user_meta_data JSONB DEFAULT '{}'::jsonb);
  CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  ${AUTH_STUB}
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id TEXT PRIMARY KEY, name TEXT, public BOOLEAN, file_size_limit INTEGER, allowed_mime_types TEXT[]);
  CREATE TABLE storage.objects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id TEXT NOT NULL, name TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
  CREATE PUBLICATION supabase_realtime;
`;

// Tests about other things start as if the legal requirements were on record and every policy had been accepted.
// Both rules themselves are tested in ridemate_policies_pglite.mjs, which asks for { strict: true }.
export const LEGAL_BASIS = `UPDATE public.ride_compliance_items SET status = 'documented', reference = 'Test record', note = 'Only for this private test';`;
export const ACCEPTED = 'CREATE OR REPLACE FUNCTION private.need_ride_acceptance() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;';

export function migrations({ strict = false } = {}) {
  const dir = path.resolve(import.meta.dirname, '../migrations');
  const all = fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort().map((n) => fs.readFileSync(path.join(dir, n), 'utf8'));
  return strict ? all : [...all, LEGAL_BASIS + ACCEPTED];
}

// Puts a route in the server's cache, as the ridemate_geo function does after asking Geoapify.
export async function cacheRoute(db, line, { seconds = 16200, metres = 275000, waypoints = [line[0], line.at(-1)] } = {}) {
  const w = waypoints.map((p) => p.map((n) => Number(n.toFixed(5))));
  await db.query(`SELECT public.geo_finish('route', $1, $2, 200)`, [{ w }, { route: { distanceMeters: metres, durationSeconds: seconds, coordinates: line } }]);
}

// Looks like a sealed value (the real sealing is tested in supabase/functions/ridemate_private). refOf: what a reviewer's screen sends back.
export const sealed = (text) => `enc:v1:${'N'.repeat(16)}:${Buffer.from(String(text).padEnd(24, '~')).toString('base64url')}`;
export const refOf = (text) => createHash('md5').update(sealed(text)).digest('hex');
export const UPI_ARGS = `'${sealed('dev.kumar@okbank')}', 'de•••@okbank'`;

// Everything a reviewer has to have approved, as plain SQL. Used by tests that are about rides, not about verification;
// the verification rules themselves are tested in ridemate_verification_pglite.mjs.
const paper = (owner, vehicle, category, { side = null, days = null, extra = '' } = {}) => `INSERT INTO public.ride_documents
  (owner_id, vehicle_id, doc_category, side, file_path, file_name, mime_type, file_size, status, expires_at, doc_number, licence_classes)
  VALUES ('${owner}', ${vehicle ? `'${vehicle}'` : 'NULL'}, '${category}', ${side ? `'${side}'` : 'NULL'}, gen_random_uuid()::text, 'd.jpg', 'image/jpeg', 10, 'approved',
    ${days === null ? 'NULL' : `CURRENT_DATE + ${days}`}, ${extra || 'NULL, NULL'});`;
export const memberPapers = (u) => `UPDATE public.ride_members SET legal_name = display_name, date_of_birth = '1995-05-05', city = 'Vijayawada', state = 'Andhra Pradesh',
    member_category = 'working_professional', safety_accepted_at = now(), phone_verified_at = now(), verified_phone = (SELECT phone FROM public.profiles WHERE id = '${u}') WHERE user_id = '${u}';
  ${paper(u, null, 'identity_age')} ${paper(u, null, 'profile_photo')}`;
export const licence = (u, days = 400) => `UPDATE public.ride_members SET driver_guidelines_accepted_at = now() WHERE user_id = '${u}';
  ${paper(u, null, 'driving_licence', { side: 'front', days, extra: "'" + sealed('AP3920110012345') + "', ARRAY['MCWG', 'LMV']" })}`;
export const vehiclePapers = (u, v, { days = 400, only = ['rc', 'insurance', 'pollution', 'front', 'rear', 'side'] } = {}) => `UPDATE public.ride_vehicles SET manufacturing_year = 2020 WHERE id = '${v}';
  ${only.map((c) => (['front', 'rear', 'side'].includes(c) ? paper(u, v, 'vehicle_photo', { side: c }) : paper(u, v, c, { days }))).join('\n')}`;
