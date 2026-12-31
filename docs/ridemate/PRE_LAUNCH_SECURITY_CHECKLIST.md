# Security checklist before a public launch

State: 31 December 2026. "Done" means built and tested by us, not certified by anybody.

## Only the owner can do this

| No. | What | Where | Time | Must before launch |
| --- | --- | --- | --- | --- |
| 1 | Set up the authenticator app and print the recovery codes | Admin > Sign-in security | 5 min | **Yes** |
| 2 | A second Super Admin with an own account and app | Sign-in security, RideMate Admin | 10 min | **Yes** |
| 3 | Then make the app a rule for all administrators | Sign-in security | 1 min | **Yes** |
| 4 | Save the Vault keys and all function secrets in a password manager | [RECOVERY.md](RECOVERY.md), parts 1 and 5 | 15 min | **Yes** |
| 5 | First real back-up, written down in System health | RECOVERY.md, part 1 | 20 min | **Yes** |
| 6 | Practise the restore with a second free project | RECOVERY.md, part 2 | 1 to 2 h | **Yes** |
| 7 | Supabase > Database > Settings: Enforce SSL | Dashboard | 1 min | Yes |
| 8 | Supabase > Authentication > Sign In / Providers > Email: at least 8 characters, letters and digits; "Secure password change" on | Dashboard | 2 min | Yes |
| 9 | Supabase > Authentication > Multi-Factor: TOTP on | Dashboard | 1 min | Yes, before no. 1 |
| 10 | Own Supabase, Netlify, GitHub, Razorpay, Brevo and Geoapify accounts: second step on, no shared passwords | Each provider | 30 min | **Yes** |
| 11 | GitHub: protect `main` (pull request and the checks), Dependabot security updates, private vulnerability reports, secret scanning | Settings > Branches, Security | 5 min | Yes |
| 12 | Name a security contact and the people in the incident guide | [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md) | 15 min | **Yes** |
| 13 | Test with real phones | [DEVICE_CHECKLIST.md](DEVICE_CHECKLIST.md) | Half a day | **Yes** |
| 14 | Payment Sandbox: failed payment and refund with Razorpay test keys | DEVICE_CHECKLIST.md, steps 14 to 18 | 1 h | **Yes** |
| 15 | Robot check: Cloudflare Turnstile keys, in the right order | [CUSTOM_DOMAIN_AND_CAPTCHA.md](../CUSTOM_DOMAIN_AND_CAPTCHA.md) | 15 min | Recommended |
| 16 | Own domain, if wanted | CUSTOM_DOMAIN_AND_CAPTCHA.md | 1 h | No |
| 17 | Legal requirements with real documents instead of placeholders | [COMPLIANCE_CHECKLIST.md](COMPLIANCE_CHECKLIST.md) | Weeks | **Yes** |

## Done and tested

HTTPS, security headers and content policy · rules on every table, with a third person who tries to read · every function asks who is calling · amounts, signatures, double payments and races · private files and short links · camera data removed, dangerous PDF refused · sealed UPI IDs and licence numbers · second step, recovery codes, "confirm that it is you" · limits · audit logs · security numbers and alerts in System health · copy and deletion of the own data · encrypted back-up with a restore test · pinned supply chain and code scanning.

## Later, and paid (nothing was bought)

- Supabase Pro ($25 a month): daily back-ups, logs for 7 days, check against leaked passwords, no pause. **Recommended before real money and real passengers in daily use.**
- An outside penetration test.
- A map provider with a contract instead of the public OpenStreetMap server.
