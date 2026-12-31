# Changing the name of the service

Nothing is renamed yet. Accounts, bookings and records do not depend on the name and stay as they are.

## Before the change
Search the name in the trade mark register of IP India (classes 39 and 42), in the Play Store and as a domain. A search engine is not enough.

## What to change
1. `brand.json`: `name`, `company`, `tagline`, `description`, `domain`, `colours`, and under `android` the `name` and `applicationId`.
2. `supabase/functions/_shared/brand.ts`: the same `name` and `company`. A test fails until both agree.
3. `src/assets/Logo.png` (square, name under the emblem). If the emblem has another place in the picture, change `logo.emblem` (left, top, right, bottom as parts of the picture).
4. `npm run brand` makes the browser icon, app icons, start screen and Play Store pictures. `node scripts/storeScreens.mjs` makes the screenshots.
5. Texts that need a person, because every member has to accept a new version: `src/content/ridemate/*.md`, `src/content/ridemate/consent.jsx`, then the version in `src/content/ridemate/version.js` with its migration. Also Terms, Privacy and Refund Policy, and `public/og.jpg` (picture of link previews).
6. Merge. Then deploy the Edge Functions that send e-mails and make receipts: `process_email_outbox`, `send_ridemate_notices`, `generate_payment_receipt`, `signed_receipt_actions`, `verify_receipt`, `get_signed_download_url`. Receipts that exist already keep the old name.
7. In the running system: Admin, Settings (name, e-mail, phone) and Admin, Website and app. In Supabase: site address, redirect addresses, e-mail templates. In Brevo: sender. In Razorpay: business name on the payment window. In Netlify: domain (docs/CUSTOM_DOMAIN_AND_CAPTCHA.md).

`applicationId` can never be changed after the first upload to Google Play. It is a test value (`com.example...`) that Google Play refuses, so nobody uploads it by accident.
