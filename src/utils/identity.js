import { supabase } from '../lib/supabase';

// The server refuses sensitive actions when the last sign-in is too old ("CONFIRM_IDENTITY"). The window that asks for the code or
// the password registers itself here; afterwards the same request is sent once more. Without the window the refusal stays.
let ask = null;
export function onIdentityNeeded(fn) { ask = fn; return () => { if (ask === fn) ask = null; }; }

const OURS = /\/(rest\/v1\/rpc|functions\/v1)\//;
export async function askingFetch(input, init) {
  const answer = await fetch(input, init);
  if (answer.ok || !ask || !OURS.test(String(input?.url ?? input))) return answer;
  if (!(await answer.clone().text().catch(() => '')).includes('CONFIRM_IDENTITY')) return answer;
  const token = await ask();
  if (!token) return answer;
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

// For what Supabase Auth does itself, such as removing an app. true: it was you, a moment ago.
export async function confirmFirst() {
  const { data } = await supabase.rpc('confirm_my_identity');
  return data === true || Boolean(await ask?.());
}
export const appsOf = async () => ((await supabase.auth.mfa.listFactors()).data?.totp ?? []).filter((f) => f.status === 'verified');
