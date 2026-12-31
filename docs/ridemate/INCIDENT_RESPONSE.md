# When something goes wrong

For the owner and the Super Admins. Print it. Nobody watches the system round the clock: System health sends notices and e-mails, but a person has to read them.

## Always, in this order

1. **Write down the time** when you noticed it, in IST. Reporting periods start here.
2. **Stop the damage** with the smallest step that works (table below).
3. **Keep the evidence before you clean up**: screenshots with the time, the lines of the log, the numbers of bookings and accounts. Do not delete accounts, rows or files. Supabase Free keeps logs for one day only, so copy them at once: Supabase > Logs > choose the source > download.
4. **Find out what was touched**: audit log, documents opened, payments, settings.
5. **Report** (see below), repair, then switch on again.
6. Within a week, write one page: what happened, why, what changes.

## Switches that work at once

| What | Where |
| --- | --- |
| No new rides, bookings, chat or payments | RideMate Admin > Settings |
| Whole RideMate closed with a message | Settings > Maintenance mode |
| Older version of the website | Netlify > Deploys > last good one > Publish deploy |
| One account | RideMate Admin > Members > decision, or Supabase > Authentication > Users > Ban user |
| End all sign-ins of one account | SQL editor: `DELETE FROM auth.sessions WHERE user_id = '…';` |
| End **all** sign-ins of everybody | `DELETE FROM auth.sessions;` Open pages stop within an hour at the latest |

## Cases

### A key or password became public
1. Make a new one at the provider (Razorpay, Brevo, Geoapify, Supabase > Settings > API keys), save it in Supabase > Edge Functions > Secrets, test, then delete the old one. Removing it from GitHub is not enough: it stays in the history.
2. Service role key: treat it as a data leak, because it reads everything. Also save the new one in the Vault as `service_role_key`.
3. Razorpay: compare all payments, refunds and transfers since the leak. Data key: [SECURITY.md](../../SECURITY.md), "Keys".

### An administrator account was taken over
1. Another Super Admin, or the owner in Supabase: end the sign-ins, set a new password, remove unknown authenticator apps (Authentication > Users > the account).
2. Take the rights away until it is clear: `UPDATE public.ride_reviewers SET is_active = false, revoked_at = now() WHERE user_id = '…';`
3. Read what was done: `SELECT * FROM public.ride_admin_audit WHERE actor_id = '…' ORDER BY created_at DESC;` and the same with `ride_verification_audit` and `audit_logs`. Look at changed settings, opened documents and UPI IDs, payouts, other new administrators.
4. If documents or personal data were opened: it is a data leak.

### Personal data was seen by the wrong people
1. Close the way (switch, account, older version). 2. Count: which data, how many people, since when, was it downloaded? 3. Keep the evidence. 4. Report. 5. Tell the people in plain words: what happened, which data, what it can mean, what we did, what they should do, whom they can ask.

### Fraud with payments
1. Settings > RideMate payments off. Do not switch off the 5-minute check: it finds money that is on the way.
2. Compare Razorpay with RideMate Admin > Payments. Put the bookings on hold. Do not pay out.
3. Tell Razorpay support. Victims in India call **1930** and use [cybercrime.gov.in](https://cybercrime.gov.in), as early as possible.
4. The voluntary fraud assistance (up to ₹1,000) stays a separate decision. Never promise a result.

### The database is down or data is missing
status.supabase.com, then [RECOVERY.md](RECOVERY.md), part 7 and part 2. Never load a back-up into the running project.

### Strange traffic
1. System health: map credits, e-mails, connections, accounts at their limit. 2. Supabase > Logs > API: which address, which path? 3. Block accounts, lower the numbers in `public.usage_limits`, switch on the CAPTCHA in Supabase > Authentication > Attack protection (first the site key in Netlify, see [CUSTOM_DOMAIN_AND_CAPTCHA.md](../CUSTOM_DOMAIN_AND_CAPTCHA.md)), or use maintenance mode. 4. The server's address limits stop by themselves; there is no bill on the free plans.

### A provider is down
| Provider | What happens | What to do |
| --- | --- | --- |
| Razorpay | Nobody can pay; bookings stay | Wait. Payments off if it takes long. The check finds late payments |
| Brevo | E-mails wait and are sent later | Look at credits and sender |
| Geoapify | No address search; saved places work | Wait, or 5:30 am IST if the credits are used |
| Netlify | Website away | netlifystatus.com |
| Supabase | Everything except the start page is away | status.supabase.com. No own replacement exists |

## Whom to report to

Ask a lawyer in every real case. This is what we found, not legal advice.

| Who | When | Basis |
| --- | --- | --- |
| **CERT-In** (incident@cert-in.org.in, form on cert-in.org.in) | Certain incidents, among them data breach, data leak and unauthorised access: **within 6 hours** of noticing, with what is known then | Directions of 28 April 2022 under section 70B(6) IT Act, for service providers, intermediaries, data centres, companies and authorities. Read in the summary of [Khaitan & Co](https://khaitanco.com/sites/default/files/2022-04/Ergo_30042022.pdf). Whether a small unregistered business is covered: ask the lawyer, and report in doubt |
| **People concerned** | Without delay, in plain words | [PIB on the DPDP Rules 2025](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf). In force for companies from 13 May 2027 ([SCC Online](https://www.scconline.com/blog/post/2025/11/14/meity-notified-digital-personal-data-protection-rules-2025/)). Do it now already: it is in our Privacy Policy |
| **Data Protection Board** | Without delay, details within 72 hours | Rule 7 of the DPDP Rules 2025, from the same date |
| **Police / 1930** | Fraud, threats, stolen identity | |
| **Razorpay** | Payment data or account touched | Their contract |

The original texts at cert-in.org.in and meity.gov.in could not be opened from the development environment. Check e-mail address, form and period there before you need them.

## Who does what

To be filled in by the owner, with phone numbers, on paper: decides and speaks for the company · second Super Admin · developer · lawyer · grievance officer.

## Practice

Twice a year, 30 minutes: "The laptop of an administrator was stolen." Go through the steps without touching the live system, and load the last back-up into a test project.
