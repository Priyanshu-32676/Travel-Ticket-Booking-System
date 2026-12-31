# Security

How YatraSetu and RideMate protect data, what stays open, and how to report a problem. State: 31 December 2026. No system is perfectly safe, and passing tests do not prove that one is.

## Report a problem

Use the contact page of the website and write "Security" in the subject, or a [private report on GitHub](https://github.com/YatraSetuTravels/Travel-Ticket-Booking-System/security/advisories/new) if the owner has switched it on. Do not open a public issue. The rules are in the Vulnerability Disclosure Policy at `/ridemate/policies/vulnerability-disclosure`. A security e-mail address is still to be named by the owner.

## What protects what

| Part | Protection |
| --- | --- |
| Transport | HTTPS everywhere, HTTP is redirected, HSTS one year. Database clients should use SSL too: Supabase setting "Enforce SSL" |
| Website | Content Security Policy without foreign scripts except Razorpay Checkout, no framing, no sniffing, strict referrer (`netlify.toml`) |
| Accounts | Supabase Auth: hashed passwords, confirmed e-mail, new sign-in tokens every hour, rate limits by Supabase. At least 8 characters, common passwords are refused by the website |
| Administrators | Authenticator app (TOTP), 10 recovery codes, asked again before money, rights, settings and private values. A notice for every new browser |
| Tables | Row Level Security on every table. Members write through functions that check the caller, the state and the amount |
| Files | Private stores, links for about 60 seconds, type checked by content, camera data removed, PDF with active content refused, every opening by a reviewer written down |
| Payments | Amounts come from the database only. Signature of Razorpay checked, then the payment is read again from Razorpay. A check every 5 minutes finds lost messages |
| Misuse | Daily limits per account in `public.usage_limits`, limits for address search and phone codes. A block always has a reason and can be appealed |
| Code | Pinned GitHub Actions, CodeQL, Dependabot, `npm audit`, no production secrets in CI |

## Which data is encrypted, and how

| Data | Protection |
| --- | --- |
| Whole database, files, back-ups of Supabase | AES-256 at rest by Supabase ([Supabase security](https://supabase.com/security)). Their promise; it cannot be checked from here |
| Passwords | Hashed by Supabase Auth (bcrypt). We never see them and store no copy |
| UPI IDs of drivers, licence numbers | **Sealed field by field**: AES-256-GCM, new random nonce each time, bound to the person, key version in front. The database refuses a plain value |
| Refund accounts of travel bookings | Encrypted in the Edge Function with `REFUND_DESTINATION_ENCRYPTION_KEY` |
| Start codes, phone codes, trip links, recovery codes | Only a hash |
| Own back-ups | AES-256-GCM, key outside of Supabase and GitHub (`scripts/backup.mjs`) |
| Names, phone numbers, dates of birth, number plates, emergency contacts, chat, positions | **Not** sealed field by field. They are searched, compared or shown to the other traveller, or must be readable in an emergency. Protected by the rules of each table, encryption at rest and short storage |
| Chat | Encrypted on the way and at rest. **Not end-to-end encrypted**: reviewers can read a chat when there is a complaint |
| Card numbers, CVV, UPI PIN, bank passwords, OTPs | Never asked for and never stored. Cards are entered at Razorpay |
| Aadhaar number | Never stored. The upload asks for a masked copy |

### Keys

The data keys are in the Supabase Vault (`ride_data_key_v1`, `ride_lookup_key`), which Supabase encrypts with a key outside the database. Only the service role can read them, so only our Edge Functions. If they are lost, the sealed values cannot be read by anybody. Copy them to a password manager once:

```sql
SELECT name, decrypted_secret FROM vault.decrypted_secrets WHERE name ~ '^ride_(data|lookup)_key';
```

Change of the data key (once a year, or when it may be known to somebody):

1. `SELECT private.add_ride_data_key();` makes the next version. New values use it at once, old ones stay readable.
2. Seal the old values again. Repeat until the answer is `{"sealed":0,"failed":0}`; one call does up to 200:
   ```sql
   SELECT net.http_post(url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/ridemate_private', headers := jsonb_build_object('Content-Type', 'application/json', 'x-scheduler-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_scheduler_secret')), body := '{}'::jsonb);
   ```
   The answer: `SELECT status_code, content FROM net._http_response ORDER BY id DESC LIMIT 1;`
3. Save the new key in the password manager. Keep the old version as long as a back-up uses it.

Changing `ride_lookup_key` would break the search for a licence that is used twice. Change it only after a leak, and have all licence numbers marked again.

## Administrators

- Two levels: **administrator** (travel bookings) and **RideMate reviewer / Super Admin** (documents, payments, settings). Give each person an own account and the lowest level that works.
- **Admin > Sign-in security**: set up the app, print the recovery codes, end other sign-ins, and (Super Admin, after having done both) make the app a rule for everybody. Until then a password is enough, so that nobody is locked out.
- Lost phone: password and one recovery code. Lost both: another Super Admin cannot help; the owner of the Supabase project removes the factor under Authentication > Users.
- One person as the only Super Admin is a risk. Have two.

## Known limits

1. If somebody takes over an **open** session of an administrator without an app, they could set up their own app. An app on every administrator account closes this.
2. Checks against leaked passwords (HaveIBeenPwned) need the Supabase Pro plan.
3. Wrong passwords are visible only in the logs of Supabase, not in System health. The Free plan keeps logs for one day.
4. `style-src` allows inline styles, because the map and the payment window need them. Scripts are strict.
5. The sign-in is kept in the browser's local storage (standard of Supabase). The content policy is what keeps foreign scripts away from it.
6. No CAPTCHA at sign-up. Cloudflare Turnstile and hCaptcha are free and supported by Supabase Auth. Both add a foreign script and need an account of the owner. Recommended when false accounts appear; until then e-mail confirmation, the limits and review by a person are in place.
7. Everything that a real attacker or a professional tester would find beyond the audit of December 2026. An outside penetration test was not done.

Related: [recovery and back-ups](docs/ridemate/RECOVERY.md), [incidents](docs/ridemate/INCIDENT_RESPONSE.md), [privacy and retention](docs/ridemate/PRIVACY_AND_RETENTION.md), [checklist before launch](docs/ridemate/PRE_LAUNCH_SECURITY_CHECKLIST.md).

## Code scanning: findings that were checked

| Finding | Where | Result |
| --- | --- | --- |
| DOM text reinterpreted as HTML | Photo preview of a receipt, a payment QR and a ticket | Not a vulnerability. The value is a `blob:` address that the browser makes for the file the person chose, and it is used only as `src` of an `<img>`, which runs nothing. All three now use `src/hooks/useImagePreview.js`, which gives an address to JPG, PNG and WebP only, so an SVG is never shown. |
| Incomplete URL substring check | Tests of `ridemate_payment` and `send_ridemate_notices` | Test code only, never deployed. Fixed: the tests compare the exact host name. |

No rule is switched off and no alert is hidden in the code.
