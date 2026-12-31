// Uses a server-side worker secret in the process environment. Never prints it.
const args = process.argv.slice(2);
const queue = args.includes('--queue');
if (queue && !args.includes('--confirm')) throw new Error('Queue mode requires --confirm after a successful dry run.');
const url = process.env.SUPABASE_URL?.replace(/\/$/,'');
const secret = process.env.RECEIPT_WORKER_SECRET;
if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !secret || secret.length < 32)
  throw new Error('Set SUPABASE_URL and RECEIPT_WORKER_SECRET securely in the process environment.');
let after = args.includes('--after') ? args[args.indexOf('--after')+1] : null;
const totals = {}; let scanned = 0;
do {
  const response = await fetch(url + '/functions/v1/migrate_historical_receipts',{
    method:'POST',headers:{'content-type':'application/json','x-receipt-worker-secret':secret},
    body:JSON.stringify({mode:queue ? 'queue' : 'dry-run',after}),signal:AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error('Migration page failed (' + response.status + '). Resume with --after ' + (after || 'START'));
  const page = await response.json();
  scanned += page.scanned;
  for (const [key,value] of Object.entries(page.counts)) totals[key] = (totals[key] || 0) + value;
  after = page.next;
  console.log(JSON.stringify({scanned,totals}));
} while (after);
if (Object.keys(totals).some(k=>k.startsWith('failed:'))) process.exitCode = 1;
