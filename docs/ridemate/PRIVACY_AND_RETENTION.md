# Privacy and retention: what is built, and what the law may still ask

State: 31 December 2026. This is not legal advice. The 32 policies are drafts until a lawyer has read them; this file changes none of them.

## What the policies promise, and what the software does

| Subject | Built |
| --- | --- |
| Consent | Every point is ticked by the person, nothing is ticked before. Step, version and time are recorded |
| Versions | Each acceptance names the policy version. A new version asks again |
| Own data | Account > My data > **Download my data**: a JSON file with the own data only. Asks for the password again if the sign-in is old. Pictures of documents, position on the map of others and names of other people are not in it. It covers RideMate, not the train, bus and flight bookings |
| Correction | Name, contacts, places and vehicles in the account; documents through "send a corrected document"; the rest by complaint |
| Deletion | Account > My data > **Ask to delete my data** makes a complaint. A Super Admin decides in the member's page (below) |
| Leaving | Hides the profile and closes the rides. Deletes nothing else |
| Position | The driver switches it on for each ride. Only the last position is kept, no path |
| Notices and e-mails | Each kind can be switched off. No advertising is sent |
| Appeal | Every restriction has a reason, and an appeal is read by a person |

## Deleting one member

**RideMate Admin > Members > the person > Personal data > Delete personal data.** Super Admin only, asks for the identity again, needs a reason, written to the audit log. It first shows what would happen.

- **Refused** while there is an open ride, payment, complaint, fraud case, plate conflict or restriction, and for staff accounts.
- **Deleted at once:** licence number, UPI ID, emergency contacts, saved places and routes, student details, devices for notices, invitations, trip links, position, open requests, notices, city, photo. The document pictures leave the storage with the next nightly run.
- **Kept for one year after the last ride:** legal name, date of birth, phone and number plate, for accidents and questions of the police. Then run it once more. The page names the date.
- **Kept as records:** bookings, payments, complaints, decisions, accepted policies, audit log. They hold a number instead of a name.
- **Chat:** stays until the nightly clean-up deletes it, because it belongs to the other person too.
- **Not touched:** the YatraSetu account itself and its travel bookings. If the person wants that too, first settle open bookings and check the tax periods.
- After loading an old back-up, delete these members again.

## Periods

"Nightly clean-up" is built and tested, and **switched off**: today it only counts. The owner switches it on in Settings after the periods are approved.

| Data | Period in the policy (proposed) | Done by |
| --- | --- | --- |
| Pictures of refused, replaced or ended documents | 90 days | Nightly clean-up |
| Chat | 90 days after the ride, longer with an open complaint | Nightly clean-up |
| Last position | End of the ride | At once, also today |
| Trip links | 30 days after the end | Nightly clean-up |
| Notices in the app | 180 days | Nightly clean-up |
| Requests without a ride | 90 days | Nightly clean-up |
| Bookings, payments, refunds, payouts | Tax and accounting law, number of years open | Nobody deletes |
| Complaints, evidence, decisions | 3 years, to be confirmed | By hand |
| Audit logs | At least one year | Nobody deletes |
| Security numbers in System health | 180 days, no names | By themselves |
| Logs of Supabase | 1 day on the Free plan | Supabase |

## Rules we found

| Rule | What it asks | Source | Here |
| --- | --- | --- | --- |
| DPDP Act 2023 and Rules 2025 | Clear notice, consent that can be withdrawn, contact person, safeguards (encryption, access control, logs, back-ups), telling people and the Board about a leak, answer to requests within 90 days | [PIB](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf), [SCC Online](https://www.scconline.com/blog/post/2025/11/14/meity-notified-digital-personal-data-protection-rules-2025/) | Mostly built. Main duties from 13 May 2027 |
| Rule 6 and 8 of these Rules | Logs and certain data for one year | SCC Online, same page | Audit logs yes. **Server logs no** |
| CERT-In Directions, 28 April 2022 | Report within 6 hours; logs for 180 days inside India; clocks in step with official time | [Khaitan & Co](https://khaitanco.com/sites/default/files/2022-04/Ergo_30042022.pdf) | Plan in [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md). **Logs no** |

The original texts at meity.gov.in and cert-in.org.in could not be opened from the development environment. These lines rest on the press office and on law publishers.

## Open questions for the lawyer

1. Does the 6-hour rule and the 180 days of logs in India apply to this business? The Free plan keeps server logs for one day, and the project is in Ireland.
2. May identity documents of Indian members be stored in Ireland?
3. One year of data in the DPDP Rules against 90 days for chat and documents in our policy: which period is right?
4. Who is the grievance officer and contact for data questions? The policies still have a placeholder.
5. Years for bookings, payments and complaints.
6. Is the masked Aadhaar copy allowed, and is another document always offered? (It is offered.)
7. Members under 18 are refused. Is the date of birth enough as proof together with the document?
