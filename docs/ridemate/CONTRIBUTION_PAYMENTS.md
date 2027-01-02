# RideMate fuel share payments

A driver can ask passengers to share the fuel cost. The passenger sees the total before booking and pays it through Razorpay, **after the ride** (or before it, if a Super Admin chooses that), to Yaarido. An admin then sends the driver's share by UPI, or refunds the passenger.

**Status (31 December 2026): deployed, and switched on in Sandbox only.** It works there once the test keys are saved and testers are added. A Super Admin can turn it on or off in **Settings > Payments** at any time. **Live** needs two things on record: the State licence or a written legal opinion, and Razorpay's written approval. The entries of 31 December 2026 say "for checking" and name no document, so they are no approval. See [COMPLIANCE_CHECKLIST.md](COMPLIANCE_CHECKLIST.md). No real passenger has paid with this code yet. While the switch `payments_enabled` is off, every ride is free and no amount or pay button appears.

This is separate from ticket payments. It has its own tables (`ride_payments`, `ride_payout_accounts`), its own functions (`ridemate_payment`, `ridemate_payment_webhook`) and its own service file. It uses the same Razorpay account and keys.

## Three ways to pay

A Super Admin chooses in **Settings > How does the passenger pay?** A booking keeps the way it was made with.

| Way | Passenger pays in the app | Driver's share | What the office does |
| --- | --- | --- | --- |
| `direct`: your fee first, the driver directly | Only the fee, before the ride. No start code without it. | Passenger pays it by UPI to the driver after the ride (QR code, UPI link or UPI ID on the booking page). The driver confirms it. | Nothing to send. Decides no-shows. |
| `before`: all to you | Everything, before the ride | Office sends it by UPI | Payouts and refunds |
| `after`: all to you | Everything, after the ride | Office sends it by UPI | Payouts and refunds |

About `direct` (`20270209090000_ride_fee_first.sql`, chosen by the owner on 1 January 2027):

- **Consent.** A driver ticks "My passengers may see this UPI ID" when offering a ride, and can take it back under Payments. Without it, bookings of that driver use `before`.
- **Who sees the UPI ID.** The passenger and the driver of a completed ride, while the share is open. It stays sealed in the database; `ridemate_private` opens it for one request. The Sandbox shows none.
- **Amount.** Fixed when the seat is confirmed (the share in a full vehicle) and filled in the QR code.
- **States of the share.** `due`, `sent` (the passenger says so), `received` (the driver says so). The driver can answer "Not received", then it is `due` again. No bank confirms any of this to the website.
- **Fee.** `fee_kept` after the ride. Cancelled before the start: refunded in full. No-show: a person decides, "Keep the fee" or "Refund passenger".
- **Reminders** after 1, 3 and 7 days, and the limit for unpaid rides, count a share that is `due`.
- **Limit of this way.** The website cannot collect, return or prove the direct payment. Written legal advice has to cover it too.

## Sandbox and Live

| | Sandbox | Live |
| --- | --- | --- |
| Money | Razorpay test money | Real |
| Who can use it | Testers that a Super Admin adds by e-mail. Nobody else sees or books a priced test ride. | Every passenger |
| Approvals | None | Both documents, written down in Settings when choosing Live |
| Keys (Supabase secrets) | `RIDEMATE_RAZORPAY_TEST_KEY_ID`, `RIDEMATE_RAZORPAY_TEST_KEY_SECRET`, or any other pair with RAZORPAY in its name that ends in ID and SECRET and holds test keys | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, the ones tickets use |

- The ON/OFF switch is separate from this choice.
- A ride, its bookings and its payment stay in the mode in which the ride was published. A test key can never take a live payment, and a live key never a test one.
- Sandbox payouts and refunds appear under Payments with "Sandbox, no real money". Record any reference, for example `SANDBOX0001`.
- If a document is taken back, live payments stop and the mode goes back to Sandbox.
- Sandbox needs no webhook: the check that runs every 5 minutes finds its payments.
- A test needs two normal member accounts (driver and passenger). An admin account cannot pay.
- Database: `20270116090000_ridemate_payment_mode.sql`. Deploy order: migration, the three functions, website.

## Points for the owner to clear up

1. **Written legal advice.** Private vehicles cannot carry people for hire without a permit. Ask whether this cost-sharing model is allowed in each state you open, and whether you need an aggregator licence. See `RIDEMATE_LEGAL_CHECKLIST.md`.
2. **Insurance.** Ask whether taking a share affects the driver's cover.
3. **Razorpay's agreement.** Ask Razorpay whether your account may collect money that you pass on to drivers, or whether you need its marketplace product.
4. **Check the limits.** ₹8 per km for cars and ₹2.50 per km for two-wheelers are starting assumptions, not official rates.
5. **The platform fee needs its own advice.** Advice about sharing petrol cost only does not cover it. A platform that earns on each ride may count as a commercial aggregator, which needs a licence in many states, and GST may apply. Ask as well whether a separate transaction fee may be charged on UPI and RuPay payments.
6. **Update the terms.** The terms in `LEGAL_DRAFTS.md` do not cover payments or the platform fee yet.

## Platform fee

The owner decided on 31 December 2026: 20% of the share for cars, 8% for bikes, 8% for scooties, and ₹2 fixed fee once per booking. Tax on the fees is 0% until a Super Admin enters a rate. The passenger pays it on top of the driver's share, in the same Razorpay payment. The driver always receives the full share.

| Example, one passenger | Driver's share | Platform fee | Transaction fee | Passenger pays |
| --- | --- | --- | --- | --- |
| Car, 100 km, driver and 3 seats | ₹200 | ₹40 | ₹2 | ₹242 |
| Bike, 20 km | ₹25 | ₹2 | ₹2 | ₹29 |

- Razorpay takes its own charge out of what Yaarido receives. It is usually about 2% plus GST: roughly ₹5.70 of ₹242, and ₹0.70 of ₹29. Check the rate of your own account.
- The rates are fixed for a ride when it is published. A change applies to rides published afterwards.
- The passenger sees share, platform fee and transaction fee before booking. The driver sees only the share.
- If the booking is cancelled, the passenger gets everything back, the fees too. Razorpay may keep its charge.
- A Super Admin changes the rates in **Admin > RideMate > Settings > Platform fee**. Each change is in the audit log.
- Database: `20270112090000_ridemate_platform_fee.sql`.

## How it works

1. The database calculates the cost of the journey: `road distance / mileage x fuel price`, at most `distance x limit per km`. Fuel prices and limits come from Settings, the mileage from the driver (it must be realistic). Without a fuel price, the limit per km is the cost. Routes far longer than the direct distance do not raise it.
2. Average = cost / everyone in the vehicle, driver included. The page fills it in. The driver may choose 15% less or more (Settings), never more than an equal share with one passenger, or 0 for a free ride. A UPI ID is needed for a share.
3. The calculation is stored with the ride. A later price change does not touch it. Passengers see every part and the highest total before booking.
4. When a booking is completed, the share is worked out again: each part of the route is divided by the people on it. The passenger pays this or the agreed amount, whichever is lower. The fees follow the final share. Both amounts stay in `ride_bookings.fare`.
5. With "Before the ride" the final number of people is not known, so nobody pays more than the share in a full vehicle.
6. **Toll is in no amount.** The pages say that everyone in the vehicle shares it equally.

| ₹900 for the journey | Each passenger's equal share | Agreed maximum ₹258 | Passenger pays |
| --- | --- | --- | --- |
| 1 passenger | ₹450 | ₹258 | ₹258, the driver bears ₹642 |
| 2 passengers | ₹300 | ₹258 | ₹258, the driver bears ₹384 |
| 3 passengers | ₹225 | ₹258 | ₹225, the driver bears ₹225 |

7. The ride starts without payment. When it is completed, the passenger gets a notice with the total and pays on the booking page (owner's decision, 31 December 2026, `20270115090000_ridemate_admin_control.sql`). Risk: a passenger may not pay. The driver's share can only be sent after the passenger has paid. In **Settings > How does the passenger pay?** a Super Admin can choose "Before the ride, all to you": then there is no start code without payment. A booking keeps the rule it was made with.
8. A completed ride that is not paid is reminded after 1, 3 and 7 days. While a booking is questioned, nobody can pay it and no payout can be recorded.
9. The server fetches the payment from Razorpay again before it marks anything paid. The browser is never trusted.

| What happens | Payment becomes | Who acts |
| --- | --- | --- |
| Passenger has paid after the ride | `payout_due` | Admin taps **Pay by UPI**, sends it from the UPI app, then records the UTR |
| Reviewer decides on a refund, or money arrives for a cancelled booking | `refund_due` | Admin refunds in the Razorpay Dashboard. The next check marks it `refunded`. |
| Marked as no-show | `on_hold` | Admin decides: pay the driver or refund the passenger |

Admins work in **Admin > RideMate > Payments**. **Accounts** on that page shows the drivers' money apart from Yaarido's fees, tax, the charge that Razorpay reported, refunds and fraud assistance. Only designated reviewers can open it. The app never sends a payout or refund by itself. Every decision is written to `ride_admin_audit`.

If payments are switched off later, no new payment can start and rides already agreed can still start. Money that is already on its way, payouts, refunds and records are still handled.

## Deployment

Get approval first, then keep this order:

1. Apply `supabase/migrations/20270106090000_ridemate_contributions.sql`. It adds two tables and five columns, and replaces `repeat_ride` and `set_ride_feature_flag`. It deletes no data.
2. Deploy `ridemate_payment`, and `ridemate_payment_webhook` with `--no-verify-jwt`.
3. Deploy `sync_ridemate_payments` with `--no-verify-jwt` and apply `20270113090000_ridemate_payment_sync.sql`. Every 5 minutes it asks Razorpay about open payments and due refunds, so a payment is not lost when the passenger closes the browser. **A webhook is optional.** To add one for faster updates: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/ridemate_payment_webhook`, events `payment.captured` and `refund.processed`, secret `RIDEMATE_RAZORPAY_WEBHOOK_SECRET` (or the ticket webhook's `RAZORPAY_WEBHOOK_SECRET`).
4. Deploy the website.
5. Test one payment, one refund and one payout in Razorpay Test Mode on staging.
6. Only then switch on "Razorpay payments" in **Admin > RideMate > Settings**.

## Tests

- `npm run test:db:ridemate` covers the limit, payment, refund and payout rules. `ridemate_fare_pglite.mjs` covers the calculation, the range, the final share, tax, disputes, reminders and accounts.
- `supabase/tests/private/fare_journey.mjs` goes from the fuel price to the UTR in real pages, with a stand-in for Razorpay.
- `supabase/functions/ridemate_payment/index.test.ts` runs both functions against stand-ins for Razorpay and Supabase.
- `src/test/ridePayments.test.jsx` covers the screens.

No real or Test Mode Razorpay payment has been made with this code.
