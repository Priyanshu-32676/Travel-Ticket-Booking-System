// Trusted server-only orphaned storage reconciliation script.
// Dry-run by default. Deletion requires --delete AND RECONCILE_ALLOW_DELETE=true.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export function findOrphans(
  objects: Array<{ name: string; created_at: string }>,
  referencedPaths: Set<string>,
  minAgeHours = 24,
  nowMs = Date.now()
): string[] {
  const cutoff = nowMs - minAgeHours * 3600 * 1000;
  return objects
    .filter((o) => !referencedPaths.has(o.name) && new Date(o.created_at).getTime() < cutoff)
    .map((o) => o.name);
}

if (import.meta.main) {
  const dryRun = !(Deno.args.includes('--delete') && Deno.env.get('RECONCILE_ALLOW_DELETE') === 'true');
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const client = createClient(url, key);

  const [r1, r2, r3, r4, r5, r6] = await Promise.all([
    client.from('payment_receipts').select('file_path'),
    client.from('tickets').select('file_path'),
    client.from('agency_settings').select('logo_path, payment_qr_path'),
    client.from('admin_payment_profiles').select('qr_path'),
    client.from('quotations').select('collector_qr_path'),
    client.from('refunds').select('proof_path'),
  ]);
  if (r1.error || r2.error || r3.error || r4.error || r5.error || r6.error) {
    console.error('Fail-closed: database reference query failed');
    Deno.exit(1);
  }

  const refs = new Set<string>();
  r1.data?.forEach((x) => refs.add(x.file_path));
  r2.data?.forEach((x) => refs.add(x.file_path));
  r3.data?.forEach((x) => {
    if (x.logo_path) refs.add(x.logo_path);
    if (x.payment_qr_path) refs.add(x.payment_qr_path);
  });
  r4.data?.forEach((x) => { if (x.qr_path) refs.add(x.qr_path); });
  r5.data?.forEach((x) => { if (x.collector_qr_path) refs.add(x.collector_qr_path); });
  r6.data?.forEach((x) => { if (x.proof_path) refs.add(x.proof_path); });

  for (const bucket of ['payment-receipts', 'confirmed-tickets', 'agency-assets', 'refund-proofs']) {
    const { data: objs, error } = await client.storage.from(bucket).list('', { limit: 1000 });
    if (error || !objs) continue;
    const orphans = findOrphans(objs as Array<{ name: string; created_at: string }>, refs);
    console.log(JSON.stringify({ bucket, dryRun, orphanCount: orphans.length }));
    if (!dryRun && orphans.length > 0) {
      await client.storage.from(bucket).remove(orphans);
    }
  }
}
