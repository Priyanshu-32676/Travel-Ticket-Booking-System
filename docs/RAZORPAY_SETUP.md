# Razorpay Standard Checkout

The integration supports INR payments for accepted quotations. Razorpay receives funds through the configured merchant account. Manual UPI remains available when the integration is disabled.

## Setup

1. Apply both Razorpay migrations, `20270101090000_razorpay.sql` and `20270102090000_razorpay_minimum.sql`, with the normal Supabase migration workflow.
2. Create Razorpay test API keys and a separate webhook secret in the Razorpay Dashboard. Configure automatic capture for the merchant account.
3. Set the following Supabase Edge Function secrets using the dashboard or CLI. Keep the key secret and webhook secret on the server.

   ```text
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=...
   ```

4. Deploy the functions to the intended Supabase project. The webhook uses its HMAC signature for authentication and must allow requests without a Supabase JWT.

   ```bash
   npx supabase functions deploy create_razorpay_order
   npx supabase functions deploy verify_razorpay_payment
   npx supabase functions deploy razorpay_webhook --no-verify-jwt
   ```

5. In Razorpay, configure a webhook pointing to `https://<project-ref>.supabase.co/functions/v1/razorpay_webhook`, with the same secret and the `payment.captured` event. Use a dedicated merchant account or ensure the endpoint receives only payments for this application.
6. Enable the gateway in the database as the database owner. This setting also allows admins to send quotations without a personal UPI QR.

   ```sql
   UPDATE public.agency_settings SET razorpay_enabled = true;
   ```

7. Set `VITE_RAZORPAY_ENABLED=true` in the frontend environment and rebuild. The default is `false`. Keep the frontend and database settings aligned. The frontend flag controls display and the database setting controls new orders.

The Edge Functions call the Razorpay REST API using Deno's `fetch`. No Node Razorpay SDK is required. The key ID is returned to Checkout by the server. The key secret never belongs in a `VITE_` variable.

For local development, put the server variables in the ignored `.env` file or a separate ignored file and pass it to the Edge runtime with `npx supabase functions serve --env-file .env`. Start the frontend with `npm run dev`. The local Supabase stack and migrations must be running first. For hosted deployments, set Edge Function secrets in Supabase and configure the Vite flag in the hosting environment.

## Payment flow

Opening Checkout accepts a valid sent quotation and reserves an order using its total in paise. The checkout callback is verified using the stored order ID and the Razorpay key secret. The server fetches the payment from Razorpay and records it only after capture, checking the order, amount and currency. The signed webhook also records captured payments if the browser closes. Repeated callbacks are handled idempotently. The booking then enters `payment_verified` and the assigned admin continues ticket processing.

An active order prevents manual receipt submission and cancellation. A dismissed checkout can be reopened using the same order. A request that times out while creating an order remains in `creating` so a retry cannot create a second order. Reconcile it against Razorpay using the local order UUID in the Razorpay order receipt. An operator must confirm the gateway result before binding the matching order ID and setting the local state to `ready`, or removing an unused reservation after confirming no order was created. Monitor webhook delivery failures and reconcile captured payments against `razorpay_orders` before making changes.

## Refunds and reporting

Refunds remain a manual operation. For a Razorpay payment, initiate the existing refund workflow, lock the original payment destination, issue the full refund through Razorpay, and record its reference and date after confirming the refund has processed. The application does not call the Razorpay Refunds API or track refund webhooks. Gateway fees and settlement amounts are not included in the existing profit calculation. Revenue attribution still uses the quotation's assigned collector.

## Go live

Use test keys and a test webhook first. Confirm a successful checkout, dismissal and reopening, duplicate webhook delivery, a captured payment with the browser closed, and the existing ticket and refund workflows. Switch both keys and webhook configuration to live mode only after verifying the test flow. Avoid mixing test and live credentials in one deployment.

Razorpay references

- https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/
- https://razorpay.com/docs/webhooks/
