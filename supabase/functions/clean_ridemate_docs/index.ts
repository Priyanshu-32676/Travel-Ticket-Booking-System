import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { isAuthorizedSchedulerRequest } from '../_shared/scheduler.ts';

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Once a night: deletes the pictures that the database names, and nothing else. The database names none while the clean-up is off.
// A path is never written to a log, because it holds the id of a member.
// deno-lint-ignore no-explicit-any
export async function cleanFiles(admin: any): Promise<{ deleted: number; error?: string }> {
  const { data: paths, error } = await admin.rpc('claim_ride_files');
  if (error) return { deleted: 0, error: 'The list could not be read' };
  if (!paths?.length) return { deleted: 0 };
  const { error: kept } = await admin.storage.from('ridemate-docs').remove(paths);
  if (kept) return { deleted: 0, error: 'The files could not be deleted' }; // not marked, so the next night tries again
  const { error: unmarked } = await admin.rpc('mark_ride_files_deleted', { p_paths: paths });
  return unmarked ? { deleted: paths.length, error: 'The files are gone but not marked' } : { deleted: paths.length };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!key || !isAuthorizedSchedulerRequest(req, Deno.env.get('EMAIL_SCHEDULER_SECRET') ?? '')) return json(401, { error: 'Unauthorized' });
  const result = await cleanFiles(createClient(Deno.env.get('SUPABASE_URL') ?? '', key, { auth: { persistSession: false } }));
  return json(result.error ? 500 : 200, result);
});
