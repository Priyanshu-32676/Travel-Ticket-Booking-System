import { withCors } from '../_shared/cors.ts';
Deno.serve(withCors(async () => new Response(JSON.stringify({ error: 'STATIC_PAYMENT_QR_DISABLED' }), {
  status: 410, headers: { 'Content-Type': 'application/json' },
})));
