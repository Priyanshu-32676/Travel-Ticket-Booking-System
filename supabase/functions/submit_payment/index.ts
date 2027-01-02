import { withCors } from '../_shared/cors.ts';
Deno.serve(withCors(async () => new Response(JSON.stringify({ error: 'MANUAL_PAYMENTS_DISABLED' }), {
  status: 410, headers: { 'Content-Type': 'application/json' },
})));
