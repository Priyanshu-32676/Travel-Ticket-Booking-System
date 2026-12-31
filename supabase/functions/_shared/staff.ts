import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const answer = (error: string, status: number) => Response.json({ error }, { status });

// A signed-in administrator, or the refusal to send back. The database decides, with the caller's own session:
// role, confirmed e-mail, and the second step of signing in where the account has one.
// Asked before a file is read or stored, so that nobody else can fill the storage.
// recent: the action moves money or shows a private account, so the last proof of who is there may not be old.
export async function requireStaff(req: Request, { recent = false } = {}) {
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return { refused: answer('AUTH_REQUIRED', 401) } as const;
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data, error } = await user.auth.getUser(token);
  if (error || !data.user?.email_confirmed_at) return { refused: answer('AUTH_REQUIRED', 401) } as const;
  const { data: state, error: failed } = await user.rpc('my_staff_session');
  if (failed) return { refused: answer('ROLE_CHECK_FAILED', 503) } as const;
  // One more in the number of the hour that System health watches. Nobody is named, and the answer does not wait for it to work.
  if (state === 'not_staff') await createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }).rpc('count_security_event', { p_kind: 'staff_refused' }).then(() => {}, () => {});
  if (state !== 'ok') return { refused: answer(state === 'second_step' ? 'SECOND_STEP_REQUIRED' : 'FORBIDDEN_ROLE', 403) } as const;
  if (recent && (await user.rpc('confirm_my_identity')).data !== true) return { refused: answer('CONFIRM_IDENTITY: Please confirm that it is you', 403) } as const;
  return { user: data.user, userClient: user, admin: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }) } as const;
}

// Our own refusals look like "CODE" or "CODE: words". Anything else comes from the database itself and stays on the server.
export function safeError(message: string | undefined): string {
  return /^[A-Z][A-Z_]{2,}(: [^\n]{1,200})?$/.test(message ?? '') ? message! : 'REQUEST_REJECTED';
}
// The database said no for good (and not: it did not answer), so the stored file can go.
export const refusedForGood = (code: string | undefined) => /^(P0001|22|23|42)/.test(code ?? '');
