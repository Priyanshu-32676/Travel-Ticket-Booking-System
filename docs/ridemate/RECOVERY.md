# Back-ups and recovery

> **There is no automatic back-up today.** The Supabase project is on the Free plan, and that plan makes none. If the database is lost now, all accounts, bookings and payments after the last back-up **you** made are lost. Make one by hand every week (part 1), and before every larger change. The Pro plan ($25 a month) makes one every day and keeps it for 7 days. Nothing was bought.

## What is where

| Part | Where the truth is | Lost if Supabase is lost? |
| --- | --- | --- |
| Website | GitHub (`main`), built by Netlify | No |
| Tables, rules, functions in the database, scheduled jobs | `supabase/migrations/` in GitHub | No |
| Edge Functions | `supabase/functions/` in GitHub | No |
| **Accounts, bookings, payments, messages** | Only the Supabase database | **Yes, without a back-up** |
| **Uploaded files** (IDs, tickets, receipts) | Only Supabase Storage. A database back-up holds the names of the files, not the files | **Yes, without a copy** |
| **Secrets** (Razorpay, Brevo, Geoapify, signing keys) | Only Supabase and the providers. Never in GitHub | **Yes.** Keep them in a password manager |
| Payments themselves | Razorpay. The Dashboard shows every payment and refund | No |

## 1. Make a back-up

Needs a computer with Docker and Node. The connection address is in Supabase under **Connect > Session pooler**. It contains the database password: do not send it to anyone and do not save it in a file.

```bash
npx supabase db dump --db-url "$DB" --role-only -f roles.sql
```

```bash
npx supabase db dump --db-url "$DB" -f schema.sql
```

```bash
npx supabase db dump --db-url "$DB" --data-only --use-copy -f data.sql
```

Files: in Supabase open **Storage**, each bucket, select all, Download. There are few files today.

The back-up holds names, telephone numbers, chats and identity documents of real people. Encrypt it (for example a 7-Zip archive with a long password), keep two copies in two places, and delete copies older than three months. Never put it into GitHub, e-mail or WhatsApp.

**A dump does not contain** the scheduled jobs, the secrets in the Vault, the rules of the file storage, and what runs when somebody signs up. All of these come from the migrations. That is why a recovery starts with the migrations, not with `schema.sql`.

## 2. Bring everything back into a new project

Tried on the private copy: see "Test of this guide" below. Never do this on the running project.

1. Create a new Supabase project in the same region (Mumbai), Postgres 17. Switch on the extensions `postgis`, `pg_cron` and `pg_net`.
2. Take the repository at the version of the back-up and run all migrations in the order of their names: `npx supabase link`, then `npx supabase db push`.
3. Load the data. Rows that the migrations wrote have to go first, and the triggers have to rest, or every old booking would send its messages again:
   1. Write a file `restore.sql`: `BEGIN;`, then `SET session_replication_role = replica;`, then one `TRUNCATE … CASCADE;` for each table that has a `COPY` line in `data.sql`, then the whole `data.sql`, then `COMMIT;`.
   2. Run it once with `psql "$NEW_DB" -v ON_ERROR_STOP=1 -f restore.sql`. If one line fails, nothing is changed.
4. Compare the number of rows of the most important tables with the old numbers: `auth.users`, `bookings`, `payments`, `ride_members`, `ride_bookings`, `ride_payments`.
5. Vault: create the secrets `project_url`, `service_role_key`, `anon_key`, `email_scheduler_secret`, `receipt_worker_secret` with the values of the **new** project. `ridemate_push_private_key` must be the old one; without it every member has to switch browser notices on again.
6. Functions: part 4. Function secrets: part 5.
7. Files: create nothing by hand (the migrations made the buckets), then upload the files with the same path and name.
8. Netlify: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, deploy.
9. Razorpay Dashboard: change the webhook addresses. Supabase Authentication: Site URL and redirect addresses. Geoapify: nothing, the key is on the server.
10. **RideMate Admin > System health** must show no red line. Then compare the open payments with the Razorpay Dashboard.

Everything after the back-up is missing. Payments of that time are in the Razorpay Dashboard; write to those customers.

## 3. The website is broken after a change

Fast, about a minute: Netlify > Deploys > choose the last good one > **Publish deploy**. Netlify then stops publishing new versions by itself; after the repair choose **Start auto publishing**.

Properly: on GitHub open the pull request that broke it > **Revert** > merge. Netlify deploys the old state. Every change of RideMate is one merge, so it can be taken back alone.

A migration is **not** taken back by this. Migrations only ever add. The older website works with the newer database.

## 4. An Edge Function is broken

Each RideMate function in Supabase is one line that loads a fixed version from GitHub. To repair or go back, deploy it again with another version:

```ts
import 'https://raw.githubusercontent.com/YatraSetuTravels/Travel-Ticket-Booking-System/<full commit>/supabase/functions/<name>/index.ts';
```

Or from the repository: `npx supabase functions deploy <name> --project-ref <ref>`. These ten run without the sign-in check of Supabase, because they check the caller themselves, and need `--no-verify-jwt`: `send_ridemate_notices`, `sync_ridemate_payments`, `ridemate_payment_webhook`, `clean_ridemate_docs`, `ridemate_geo`, `razorpay_webhook`, `generate_payment_receipt`, `verify_receipt`, `migrate_historical_receipts`, `railradar_public`. All others need the check (state of 31 December 2026).

## 5. Names of all settings

Only names. The values belong into a password manager, with the date of the last change.

| Where | Names |
| --- | --- |
| Netlify | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_RIDEMATE_ENABLED`, `VITE_RIDEMATE_PUBLIC_ONLY`, `VITE_RIDEMATE_ENROLLMENT_ONLY`, `VITE_RAZORPAY_ENABLED`, `VITE_MAP_TILE_URL`, `VITE_MAP_TILE_CREDIT` |
| Supabase, function secrets, payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RIDEMATE_RAZORPAY_WEBHOOK_SECRET`, `RIDEMATE_RAZORPAY_TEST_KEY_ID`, `RIDEMATE_RAZORPAY_TEST_KEY_SECRET`, `REFUND_DESTINATION_ENCRYPTION_KEY`, `REFUND_EXTERNAL_ENABLED` |
| Messages | `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `EMAIL_SCHEDULER_SECRET`, `APP_BASE_URL`; optional `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` |
| Maps and trains | `GEOAPIFY_API_KEY`, `GEO_EXTRA_ORIGINS`, `RAILRADAR_API_KEY`, `RAILRADAR_REDIS_REST_URL`, `RAILRADAR_REDIS_REST_TOKEN` |
| Receipts | `RECEIPT_WORKER_SECRET`, `RECEIPT_SIGNING_KEY_ID`, `RECEIPT_SIGNING_PRIVATE_KEY`, `RECEIPT_SIGNING_PUBLIC_KEY` |
| Supabase Vault | `project_url`, `service_role_key`, `anon_key`, `email_scheduler_secret`, `receipt_worker_secret`, `ridemate_push_private_key` |

If `REFUND_DESTINATION_ENCRYPTION_KEY` or `RECEIPT_SIGNING_PRIVATE_KEY` is lost, saved refund accounts can no longer be read and old receipts can no longer be signed the same way. Save these two first.

## 6. Which version is running

- Database: `SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 5;` must match the newest files in `supabase/migrations/`.
- Website: Netlify > Deploys shows the commit.
- Functions: the commit is in the one line of each function.
- GitHub has no releases or tags. After each large step make one (GitHub > Releases > Draft a new release), so that "the last good version" has a name.
- `main` is not protected on GitHub. Recommended: Settings > Branches > require a pull request and the four checks.

## 7. First aid

| What you see | Do this |
| --- | --- |
| Whole website white or an error page | Part 3 |
| Website opens, nothing loads, login fails | status.supabase.com. Is the project **paused** (Free plan, after a week without use)? Supabase > Restore |
| "Address search is not available" | System health: map credits. Comes back at 5:30 am IST |
| No e-mails | System health and Brevo: credits, sender, key |
| A customer paid, the booking says unpaid | Wait 5 minutes. Then look for the payment in Razorpay and compare the booking number. Never ask for a second payment |
| Something dangerous with rides | RideMate Admin > Settings: rides off, or maintenance mode. It works at once |
| A key became public | Make a new one at the provider, save it in Supabase, delete the old one. Then look for misuse |
| A Super Admin account was taken over | Supabase > Authentication: end its sessions and change the password. Then the audit log: what was changed? |

System health tells the Super Admins about red problems twice an hour. It runs **inside** Supabase, so it is silent when Supabase is down. A free outside watch (for example UptimeRobot on `/ridemate`) would see that; it is not set up.

## Test of this guide

Part 1 and the steps 2 and 3 of part 2 were done once on the private copy with 5,068 invented accounts, on 31 December 2026: back-up of 758 MB in 18 seconds, all migrations into an empty database in 24 seconds, data loaded in 12 seconds. All 121 tables had the same number of rows afterwards, and an old account could sign in and see its booking. **Not tested:** a real new Supabase project, the files, the secrets and the change of the addresses. A practice with a second free project is worth an afternoon.
