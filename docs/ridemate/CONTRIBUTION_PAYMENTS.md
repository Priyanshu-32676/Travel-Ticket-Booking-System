# RideMate petrol and toll payments

A driver can ask passengers to share petrol and toll. The passenger pays YatraSetu through Razorpay. After the ride, an admin sends the money to the driver by UPI.

**Status (30 December 2026): deployed, switched off.** The migration, both functions (pinned to commit `5cf862f`) and the website are live. The switch `payments_enabled` is off. While it is off, every ride is free and no amount or pay button appears. Not done: steps 3, 5 and 6 of the deployment list below.

This is separate from ticket payments. It has its own tables (`ride_payments`, `ride_payout_accounts`), its own functions (`ridemate_payment`, `ridemate_payment_webhook`) and its own service file. It uses the same Razorpay account and keys.

## Before you switch it on

1. **Written legal advice.** Private vehicles cannot carry people for hire without a permit. Ask whether this cost-sharing model is allowed in each state you open, and whether you need an aggregator licence. See `RIDEMATE_LEGAL_CHECKLIST.md`.
2. **Insurance.** Ask whether taking a share affects the driver's cover.
3. **Razorpay's agreement.** Ask Razorpay whether your account may collect money that you pass on to drivers, or whether you need its marketplace product.
4. **Check the limits.** ₹8 per km for cars and ₹2.50 per km for two-wheelers are starting assumptions, not official rates.
5. **Update the website text.** The RideMate landing page FAQ says no fares are charged. The terms in `LEGAL_DRAFTS.md` do not cover payments yet.

## How it works

1. The driver enters an amount per seat and a UPI ID before publishing. 0 means free.
2. The database limits it to `distance x rate per km / everyone in the vehicle, driver included`, so the driver always bears a share. Routes far longer than the direct distance do not raise the limit.
3. The amount cannot change after publishing. Passengers see it before booking and pay only for the part of the route they travel.
4. After the seat is confirmed, the passenger pays on the booking page. Without payment there is no start code, so the ride cannot start.
5. The server fetches the payment from Razorpay again before it marks anything paid. The browser is never trusted.

| What happens | Payment becomes | Who acts |
| --- | --- | --- |
| Ride completed | `payout_due` | Admin sends UPI, then records the UTR |
| Cancelled, or paid after cancelling | `refund_due` | Admin refunds in the Razorpay Dashboard. The webhook marks it `refunded`. |
| Marked as no-show | `on_hold` | Admin decides: pay the driver or refund the passenger |

Admins work in **Admin > RideMate > Payments**. Only designated reviewers can open it. The app never sends a payout or refund by itself. Every decision is written to `ride_admin_audit`.

If payments are switched off later, rides already agreed can still start without payment. Payouts and refunds already due stay in the list.

## Deployment

Get approval first, then keep this order:

1. Apply `supabase/migrations/20270106090000_ridemate_contributions.sql`. It adds two tables and five columns, and replaces `repeat_ride` and `set_ride_feature_flag`. It deletes no data.
2. Deploy `ridemate_payment`, and `ridemate_payment_webhook` with `--no-verify-jwt`.
3. In Razorpay, add a second webhook: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/ridemate_payment_webhook`, with the events `payment.captured` and `refund.processed`. Use a new secret and save it in Supabase as `RIDEMATE_RAZORPAY_WEBHOOK_SECRET`. If that is not set, the function uses `RAZORPAY_WEBHOOK_SECRET`. Each webhook ignores the other module's payments.
4. Deploy the website.
5. Test one payment, one refund and one payout in Razorpay Test Mode on staging.
6. Only then switch on "Petrol and toll payments" in **Admin > RideMate > Settings**.

## Tests

- `npm run test:db:ridemate` covers the limit, payment, refund and payout rules.
- `supabase/functions/ridemate_payment/index.test.ts` runs both functions against stand-ins for Razorpay and Supabase.
- `src/test/ridePayments.test.jsx` covers the screens.

No real or Test Mode Razorpay payment has been made with this code.
