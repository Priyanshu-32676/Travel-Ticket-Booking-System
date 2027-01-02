# Changing the name of the service

The service was called YatraSetu Travels until the end of 2026 and is called **Yaarido** since then. Accounts, bookings and records do not depend on the name and stayed as they were. This page says how the change was made, and what to do if it ever has to change again.

## Before a change
Search the name in the trade mark register of IP India (classes 39 and 42, also the phonetic search), in the Play Store and as a domain. A search engine is not enough. For Yaarido the phonetic search is still open: a ride app called Yaary exists in Hyderabad.

## What to change
1. `brand.json`: `name`, `company`, `formerly`, `tagline`, `taglineEnglish`, `description`, `supportEmail`, `domain`, `colours`, and under `android` the `name` and `applicationId`.
2. `supabase/functions/_shared/brand.ts`: the same names, tagline and support address, and `RENAMED_AT`. A receipt keeps the name that stands in its file, so the check page names the former issuer for receipts signed before that moment. A test fails until both files agree.
3. The drawings in `brand/`: `logo.svg` (emblem with the words), `emblem.svg` (without the words), `icon.svg` (simple form for small sizes).
4. `CHROMIUM=/path/to/chromium npm run brand` makes the logo of the website and of receipts, browser icon, app icons, start screen, link preview and Play Store pictures. `node scripts/storeScreens.mjs` makes the screenshots.
5. Texts that every member has to accept again: `src/content/ridemate/*.md`, `src/content/ridemate/consent.jsx`, then the version in `src/content/ridemate/version.js` with its migration.
6. Texts that the database writes itself, and the name and support address in Settings: a migration like `20270205090000_rename_to_yaarido.sql`.
7. Apply the migration and merge. Then deploy the Edge Functions that send e-mails, make receipts or name the issuer: `process_email_outbox`, `send_ridemate_notices`, `generate_payment_receipt`, `migrate_historical_receipts`, `signed_receipt_actions`, `verify_receipt`, `get_signed_download_url`.
8. By hand, outside this project: Supabase (subject and text of the sign-in e-mails, sender name), Brevo (sender), Razorpay (business name), Netlify (site name or own domain, see docs/CUSTOM_DOMAIN_AND_CAPTCHA.md).

The numbers of receipts still begin with `YST-`: it is one running series, and a new prefix would break it.

`applicationId` can never be changed after the first upload to Google Play. For Yaarido it is `in.yaarido.app`. Nothing has been uploaded yet, so it can still be changed until then.
