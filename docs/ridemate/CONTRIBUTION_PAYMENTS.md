# RideMate petrol and toll payments

A driver can ask passengers to share petrol and toll. The passenger pays YatraSetu through Razorpay. After the ride, an admin sends the money to the driver by UPI.

**Status (31 December 2026): deployed, and switched off.** The database refuses to switch it on until the legal requirements for payments are on record, see [COMPLIANCE_CHECKLIST.md](COMPLIANCE_CHECKLIST.md). No real passenger has paid with this code yet. While the switch `payments_enabled` is off, every ride is free and no amount or pay button appears.

This is separate from ticket payments. It has its own tables (`ride_payments`, `ride_payout_accounts`), its own functions (`ridemate_payment`, `ridemate_payment_webhook`) and its own service file. It uses the same Razorpay account and keys.

## Points for the owner to clear up

1. **Written legal advice.** Private vehicles cannot carry people for hire without a permit. Ask whether this cost-sharing model is allowed in each state you open, and whether you need an aggregator licence. See `RIDEMATE_LEGAL_CHECKLIST.md`.
2. **Insurance.** Ask whether taking a share affects the driver's cover.
3. **Razorpay's agreement.** Ask Razorpay whether your account may collect money that you pass on to drivers, or whether you need its marketplace product.
4. **Check the limits.** ₹8 per km for cars and ₹2.50 per km for two-wheelers are starting assumptions, not official rates.
5. **The platform fee needs its own advice.** Advice about sharing petrol cost only does not cover it. A platform that earns on each ride may count as a commercial aggregator, which needs a licence in many states, and GST may apply. Ask as well whether a separate transaction fee may be charged on UPI and RuPay payments.
6. **Update the terms.** The terms in `LEGAL_DRAFTS.md` do not cover payments or the platform fee yet.

## Platform fee

The owner decided on 31 December 2026: 20% of the share for cars, 8% for two-wheelers, and ₹2 transaction fee once per booking. The passenger pays it on top of the driver's share, in the same Razorpay payment. The driver always receives the full share.

| Example, one passenger | Driver's share | Platform fee | Transaction fee | Passenger pays |
| --- | --- | --- | --- | --- |
| Car, 100 km, driver and 3 seats | ₹200 | ₹40 | ₹2 | ₹242 |
| Bike, 20 km | ₹25 | ₹2 | ₹2 | ₹29 |

- Razorpay takes its own charge out of what YatraSetu receives. It is usually about 2% plus GST: roughly ₹5.70 of ₹242, and ₹0.70 of ₹29. Check the rate of your own account.
- The rates are fixed for a ride when it is published. A change applies to rides published afterwards.
- The passenger sees share, platform fee and transaction fee before booking. The driver sees only the share.
- If the booking is cancelled, the passenger gets everything back, the fees too. Razorpay may keep its charge.
- Reviewers change the rates in **Admin > RideMate > Settings > Platform fee**. Each change is in the audit log.
- Database: `20270112090000_ridemate_platform_fee.sql`.

## How it works

1. The driver enters an amount per seat and a UPI ID before publishing. 0 means free.
2. The database limits it to `distance x rate per km / everyone in the vehicle, driver included`, so the driver always bears a share. Routes far longer than the direct distance do not raise the limit.
3. The amount cannot change after publishing. Passengers see it before booking and pay only for the part of the route they travel.
4. After the seat is confirmed, the passenger pays on the booking page. Without payment there is no start code, so the ride cannot start.
5. The server fetches the payment from Razorpay again before it marks anything paid. The browser is never trusted.

| What happens | Payment becomes | Who acts |
| --- | --- | --- |
| Ride completed | `payout_due` | Admin taps **Pay by UPI**, sends it from the UPI app, then records the UTR |
| Cancelled, or paid after cancelling | `refund_due` | Admin refunds in the Razorpay Dashboard. The next check marks it `refunded`. |
| Marked as no-show | `on_hold` | Admin decides: pay the driver or refund the passenger |

Admins work in **Admin > RideMate > Payments**. Only designated reviewers can open it. The app never sends a payout or refund by itself. Every decision is written to `ride_admin_audit`.

If payments are switched off later, rides already agreed can still start without payment. Payouts and refunds already due stay in the list.

## Deployment

Get approval first, then keep this order:

1. Apply `supabase/migrations/20270106090000_ridemate_contributions.sql`. It adds two tables and five columns, and replaces `repeat_ride` and `set_ride_feature_flag`. It deletes no data.
2. Deploy `ridemate_payment`, and `ridemate_payment_webhook` with `--no-verify-jwt`.
3. Deploy `sync_ridemate_payments` with `--no-verify-jwt` and apply `20270113090000_ridemate_payment_sync.sql`. Every 5 minutes it asks Razorpay about open payments and due refunds, so a payment is not lost when the passenger closes the browser. **A webhook is optional.** To add one for faster updates: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/ridemate_payment_webhook`, events `payment.captured` and `refund.processed`, secret `RIDEMATE_RAZORPAY_WEBHOOK_SECRET` (or the ticket webhook's `RAZORPAY_WEBHOOK_SECRET`).
4. Deploy the website.
5. Test one payment, one refund and one payout in Razorpay Test Mode on staging.
6. Only then switch on "Petrol and toll payments" in **Admin > RideMate > Settings**.

## Tests

- `npm run test:db:ridemate` covers the limit, payment, refund and payout rules.
- `supabase/functions/ridemate_payment/index.test.ts` runs both functions against stand-ins for Razorpay and Supabase.
- `src/test/ridePayments.test.jsx` covers the screens.

No real or Test Mode Razorpay payment has been made with this code.
