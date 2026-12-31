// The parts of a Supabase project that the migrations expect to find already in place.
import fs from 'node:fs';
import path from 'node:path';

export const BOOTSTRAP = `
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ, raw_user_meta_data JSONB DEFAULT '{}'::jsonb);
  CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id TEXT PRIMARY KEY, name TEXT, public BOOLEAN, file_size_limit INTEGER, allowed_mime_types TEXT[]);
  CREATE TABLE storage.objects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id TEXT NOT NULL, name TEXT NOT NULL);
  CREATE PUBLICATION supabase_realtime;
`;

export function migrations() {
  const dir = path.resolve(import.meta.dirname, '../migrations');
  return fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort().map((n) => fs.readFileSync(path.join(dir, n), 'utf8'));
}

// Puts a route in the server's cache, as the ridemate_geo function does after asking Geoapify.
export async function cacheRoute(db, line, { seconds = 16200, metres = 275000, waypoints = [line[0], line.at(-1)] } = {}) {
  const w = waypoints.map((p) => p.map((n) => Number(n.toFixed(5))));
  await db.query(`SELECT public.geo_finish('route', $1, $2, 200)`, [{ w }, { route: { distanceMeters: metres, durationSeconds: seconds, coordinates: line } }]);
}
