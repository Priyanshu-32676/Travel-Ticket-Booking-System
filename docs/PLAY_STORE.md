# Publishing in the Play Store

Prepared, not submitted. Nothing here means that Google has approved anything. Limits and rules were looked up in the Play Console help at the end of 2026; the form itself has the last word.

## Still needed from the owner
| | What | Why |
|---|---|---|
| 1 | Your yes to the package name `in.yaarido.app` | The package name can never be changed after the first upload. The app opens the address in `brand.json` |
| 2 | Upload key and environment `play-store` | docs/ANDROID_APP.md, "Signing" |
| 3 | Fingerprints in `brand.json` | Otherwise an address bar stays visible |
| 4 | Developer account verified, with a public address and phone number if it is an organisation | Google checks it |
| 5 | Closed test with at least 12 testers for 14 days in a row | Only for a personal account made after 13 November 2023 ([Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)) |
| 6 | Real business name, address and contact in the policies | Placeholders are still in the RideMate policies |
| 7 | Tests on real phones, one real payment | docs/ridemate/DEVICE_CHECKLIST.md |
| 8 | Reviewer account (below) | The review cannot sign in otherwise |

## Listing
**App name** (30 at most): `Yaarido – Rides & Travel` (24). Under the icon on the phone stands only `Yaarido`.
**Category**: Travel and Local. **Free**. **Contains ads**: no. **Countries**: India.

**Short description** (80 at most):
> Share bike and car rides every day. Train and flight tickets too.

**Full description** (4,000 at most):
> Har Safar, Yaari Ke Saath. Every journey, together.
>
> Share a bike or car ride with people going your way: to college, to work or to another city. Ask for train and flight tickets in the same app.
>
> RIDEMATE: SHARED RIDES
> Find a ride, offer your empty seats or ask for a ride. Drivers can repeat a ride on other days. Members who travel the same way share the fuel cost. Our team checks one identity document of each member, and licence, registration and insurance of each driver. The driver pays a part too. It is not a taxi service.
>
> TRAIN AND FLIGHT TICKETS
> Tell us where and when you travel. Our team checks the request and sends you a quotation with the fare and our service fee. You pay only if you accept it. Your ticket and receipt are then in the app.
>
> MY TRIPS
> All your bookings in one place: status, price, ticket, receipt, and the state of a refund.
>
> SAFETY
> Share your trip with family by link, see the driver's position while it is shared, and call 112 from the app. We are not an emergency service.
>
> CLEAR PAYMENT
> Pay with UPI, card or net banking through Razorpay. We show the fee before you pay.
>
> We are independent. We are not Indian Railways or IRCTC, and we do not represent an airline or a government body. Bus tickets are not available yet.

Do not add numbers of customers, ratings, "official", "cheapest" or awards.

**Pictures** in `android/store/`
| File | Size asked for |
|---|---|
| `icon-512.png` | 512 x 512, PNG, up to 1 MB |
| `feature-1024x500.png` | 1024 x 500, JPEG or PNG without transparency |
| `developer-icon-512.jpg` | Developer page: 512 x 512, JPEG, up to 1 MB |
| `developer-header-4096x2304.jpg` | Developer page: 4096 x 2304, JPEG, up to 2 MB |
| `screens/*.png` | 1080 x 1920, 9:16, 2 to 8 pictures. Real pages with sample data |

**Addresses** (on https://yaarido.in): privacy `/privacy`, terms `/terms`, account deletion `/delete-account`, RideMate policies `/ridemate/policies`. The deletion page works without the app and without signing in; in the app it is under Profile.

**Release notes 1.0.0**
> First version: find, offer and request shared bike and car rides, train and flight requests with quotations, My Trips, tickets and receipts.

## Payments
Tickets and rides are physical services, for which Google Play's billing is not used ([Google](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en)). Razorpay stays. Nothing digital is sold in the app.

## Data safety, draft from what the system really stores
Data leaves the phone: **yes**. Encrypted on the way: **yes** (HTTPS only). People can ask for deletion: **yes**. The website inside the app belongs to us, so its data counts.
Shared with others: **no** for the companies that work for us (Supabase, Netlify, Razorpay, Brevo, Ola Maps). What one member shows to another in a ride happens because the member asks for it and is explained before. Check this answer again if a company is added.

| Google's type | Collected | Needed or optional | Why |
|---|---|---|---|
| Name, e-mail address, phone number, user id | yes | needed (phone: for RideMate) | App functions, account |
| Address: city, saved places | yes | optional | App functions |
| Other personal data: date of birth, gender and age of passengers, identity document, licence | yes | needed for the service that asks for it | App functions, fraud prevention |
| Payment info: UPI ID of a driver. Card data is entered at Razorpay and never reaches us | yes | optional | App functions |
| Purchase history: bookings, payments, refunds | yes | needed | App functions |
| Approximate and precise location, only while the app is open | yes | optional | App functions |
| Messages in the app: chat of a ride, complaints | yes | optional | App functions, safety |
| Photos: profile, vehicle, documents, evidence | yes | optional | App functions, fraud prevention |
| Files: PDF documents, payment proof | yes | optional | App functions |
| Device identifiers: address for notices | yes | optional | App functions |
| App activity: security log of sign-ins and important actions | yes | needed | Security |
| Health, contacts of the phone, calendar, audio, browsing history, advertising id | no | | |

Emergency contacts are typed in by the member; the phone's address book is never read. Analytics and advertising: none.

## Other forms
- **Sign-in needed**: yes. Give the reviewer account.
- **Target group**: 18 and over. Not for children.
- **Content rating**: category "Utility, productivity, communication or other". Truthful answers: people can write to each other (chat after a confirmed booking), can share their position with the other person in a ride, can buy physical services. No violence, sex, drugs, gambling. Messages and people can be reported and blocked.
- **Location**: only while in use. No background location, so no extra form and no video.
- **Financial features**: none. No loans, wallet or investment.
- **Government app**: no. **News**: no. **Health**: no.
- **Permissions**: notices (state of a booking), position (pickup point, sharing a ride).

## Account for the reviewer
Make it by hand and do not use a real person's data or documents:
1. A new customer account with an address of your own domain, for example `play-review@...`, without authenticator app. Password only in the Play Console form.
2. One sample booking with a quotation that is not paid, so that every page has content. Write "Google Play review" in the special requests.
3. No staff rights and no approved driver documents. Do not make up documents to get a member verified.
4. If CAPTCHA is switched on, try the sign-in from another network first.

Text for the form:
> Sign in with the e-mail and password above. Home shows the services. My trips shows a booking with a quotation. Prices are quoted by our team within working hours, so a new request has no price at once. RideMate opens after an identity check by our team; its pages can be seen without it. Payment is for physical transport and uses Razorpay. Please do not pay. Account deletion: Profile, "Delete your account".

After the review: change the password.

## Way to production
1. **Internal testing** (up to 100 people, no review time): upload the signed bundle, install from the link, check that no address bar is visible.
2. **Closed testing**: list of testers by e-mail, 12 or more, 14 days in a row. Ask them to book, look at trips and write feedback; note what you changed.
3. **Production access**: answer the questions about the test. Then start with a small share of users (for example 20%).
4. New versions: raise `versionCode`, signed bundle, release notes.

Google asks new apps to target Android 16 (API 36) ([Google](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en-GB_ALL)); the build checks this.
