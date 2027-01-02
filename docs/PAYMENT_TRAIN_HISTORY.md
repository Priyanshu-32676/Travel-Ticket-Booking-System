# Payment feedback, train status and history

## Local changes

Checkout failure and dismissal remain visible on the booking page for the current browser session. A verification timeout leaves payment pending. Refresh payment status checks the owned Razorpay order on the server before permitting a retry. Captured payments are recorded through the existing capture RPC. Static QR receipts continue through manual verification.

The landing page offers public train search and status. The customer dashboard also offers direct checks for booked trains. Searches are user initiated, with up to five train-only recent searches stored in the browser. The public Edge Function allows only search and live status. Redis shares the existing provider budget and caps additional anonymous upstream fetches at 50/month and 3/minute. Cached results do not consume an upstream request. The provider can still return unavailable or stale data.

Customer history uses customer-scoped records and downloadable tickets. Admin history follows the existing assignment-scoped RLS policies. The activity tab shows the signed-in admin's own audit actions through a verified-admin RPC. Completed journeys are confirmed bookings whose journey date has passed.

## Coordination and rollout

These changes are local. Coordinate the following with the backend/database owner before rollout:

1. Review and apply migration 20270102090000_admin_activity_history.sql. It adds a restricted RPC and does not grant direct access to audit logs.
2. Deploy railradar and railradar_public, since the shared proxy changed. The public function must have JWT verification disabled. Its allowlist and Redis limits remain enforced in code. Configure the existing RAILRADAR_API_KEY, RAILRADAR_REDIS_REST_URL and RAILRADAR_REDIS_REST_TOKEN as Edge Function secrets.
3. Redeploy create_razorpay_order and verify_razorpay_payment with the existing Razorpay secrets. Keep the existing signed webhook deployed and enabled for payment.captured. Confirm capture settings in Razorpay.
4. Deploy the frontend after the functions and migration are ready. Use VITE_RAZORPAY_ENABLED=true only for the configured gateway flow.

Example Supabase CLI commands, to be run by the authorized deployment owner after review:

    supabase functions deploy railradar
    supabase functions deploy railradar_public --no-verify-jwt
    supabase functions deploy create_razorpay_order
    supabase functions deploy verify_razorpay_payment

Do not put secret values in source files or command history. The public function needs no new provider key. If a QR expires, the UI reports expiry when Razorpay supplies that reason. Opening checkout again uses the existing unpaid order and lets Razorpay present the available payment methods. Order creation that timed out requires server-side reconciliation with Razorpay before another order can be created.

## Verification

Run npm test, npm run lint and npm run build. In Razorpay test mode, exercise success, decline, dismissal, QR expiry, a refresh during verification and a disconnected callback. Check the webhook and verify that only a captured payment advances the booking. Test customer and admin history with separate accounts and verify assignment scope. Check the landing and dashboard at 360, 390, 768, 1024 and 1440 pixels, including reduced motion.
