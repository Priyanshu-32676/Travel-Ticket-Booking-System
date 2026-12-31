// The parts of Supabase Auth that our rules ask about. Someone who signed in a moment ago with a password; a test can say otherwise:
//   SET request.jwt.claims = '{"aal": "aal2", "amr": [{"method": "totp", "timestamp": 1767225600}]}'
export const AUTH_STUB = `
  ALTER TABLE IF EXISTS auth.users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
  CREATE TABLE IF NOT EXISTS auth.mfa_factors (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL, status TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS auth.sessions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(), refreshed_at TIMESTAMP, user_agent TEXT);
  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb,
      jsonb_build_object('aal', 'aal1', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch FROM now()))::bigint)))) $$;
`;
