# Back-ups and recovery

> **There is no automatic back-up today.** The Supabase project is on the Free plan, and that plan makes none. If the database is lost now, all accounts, bookings and payments after the last back-up **you** made are lost. Make one every week (part 1), and before every larger change. The Pro plan ($25 a month) makes one every day and keeps it for 7 days. Nothing was bought.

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

`scripts/backup.mjs` makes **one encrypted file** with accounts, bookings, payments, messages and all uploaded files, reads it back and compares every part. Encryption: AES-256-GCM. Without the key nobody can open it, you neither.

You need a computer with [Node 22](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running) and this repository. About 10 minutes the first time.

**Once: the key.** Save the line in your password manager. Never keep it next to a back-up, in GitHub or in a chat.

```bash
node scripts/backup.mjs key
```

**Once: the Vault keys.** They are deliberately not in the back-up: whoever finds the file and its key still cannot read UPI IDs and licence numbers. Supabase > SQL editor, then copy the lines into the password manager:

```sql
SELECT name, decrypted_secret FROM vault.decrypted_secrets WHERE name ~ '^ride_';
```

**Every week, and before every larger change.** Name a folder outside of the project, best an encrypted USB disk:

```bash
node scripts/backup.mjs make E:/backups
```

It asks for three things and shows none of them: the back-up key, the database address (Supabase > **Connect** > Session pooler, with your database password in it) and the service role key (Settings > API keys). At the end it shows a **fingerprint**. Copy it into **RideMate Admin > System health > Write down a back-up**. System health reminds the Super Admins when the last one is older than 8 days.

Look into it at any time, without loading it:

```bash
node scripts/backup.mjs check E:/backups/yatrasetu-2027-01-10-09-30.backup
```

Keep two copies in two places, the last 4 weekly and 3 monthly ones, and delete older ones: they hold data that members may have asked us to delete. After loading a back-up, delete again whoever was deleted since (`ride_verification_audit`, `ERASE_MEMBER_DATA`).

Not in the file: open sign-ins (everybody signs in again), the Vault, the secrets of the functions (part 5). Tables, rules and jobs come from the migrations; `schema.sql` is in the file only for comparison.

## 2. Bring everything back into a new project

Tried on the private copy: see "Test of this guide" below. Never do this on the running project.

1. Create a new Supabase project, Postgres 17. The project of today is in Ireland (`eu-west-1`); Mumbai would be nearer to the members, but the Privacy Policy then has to say so. Switch on the extensions `postgis`, `pg_cron` and `pg_net`.
2. Take the repository at the version of the back-up and run all migrations in the order of their names: `npx supabase link`, then `npx supabase db push`.
3. Open the back-up into a new folder, then load it. The tool asks for the address and key of the **new** project. It refuses the project the back-up came from and every project that already has accounts, rests the triggers so that no old message is sent again, puts the files back, and compares all rows and fingerprints. If the database part fails, nothing is changed.

   ```bash
   node scripts/backup.mjs open E:/backups/yatrasetu-2027-01-10-09-30.backup C:/temp/opened
   ```

   ```bash
   node scripts/backup.mjs restore C:/temp/opened
   ```

   Then delete `C:/temp/opened`: it holds everything in the clear.
4. Put the old Vault keys back, or UPI IDs and licence numbers stay closed. SQL editor of the new project, once for each saved `ride_data_key_v…` and `ride_lookup_key`:

   ```sql
   SELECT vault.update_secret(id, '<saved value>') FROM vault.secrets WHERE name = 'ride_data_key_v1';
   ```

   For a version that does not exist yet: `SELECT vault.create_secret('<saved value>', 'ride_data_key_v2');`
5. Vault: create the secrets `project_url`, `service_role_key`, `anon_key`, `email_scheduler_secret`, `receipt_worker_secret` with the values of the **new** project. `ridemate_push_private_key` must be the old one; without it every member has to switch browser notices on again.
6. Functions: part 4. Function secrets: part 5.
7. Files: done in step 3.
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
| Supabase Vault | `project_url`, `service_role_key`, `anon_key`, `email_scheduler_secret`, `receipt_worker_secret`, `ridemate_push_private_key`, `ride_data_key_v1` (and higher), `ride_lookup_key` |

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
| A key became public, an administrator account was taken over, data was seen by others | [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md) |

System health tells the Super Admins about red problems twice an hour. It runs **inside** Supabase, so it is silent when Supabase is down. A free outside watch (for example UptimeRobot on `/ridemate`) would see that; it is not set up.

## Test of this guide

Done on 31 December 2026 on the private copy with 5,125 invented accounts, not with real data:

- `make`: 122 tables (about 800 MB) and 20 files into one file of 332 MB in 79 seconds, read back and compared.
- `open`, an empty database with all 52 migrations, `restore`: 17 seconds. All 122 tables had the same number of rows, all 20 files the same fingerprint.
- Loading into the source project and into a project with accounts was refused.
- Vault: before step 4 none of the 10 sealed UPI IDs could be opened, after it all 10.
- Automatic tests: a wrong key, one changed byte and a cut file are refused and leave nothing behind (`src/test/backupTool.test.js`).
- In an earlier practice an old account could sign in and see its booking.

**Not tested:** a back-up of the real project (only the owner has the database password), a real new Supabase project, Windows, and the change of the addresses. The first real back-up is made by the owner with part 1; then practise part 2 once with a second free project.
