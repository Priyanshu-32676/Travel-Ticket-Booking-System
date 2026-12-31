# RideMate messages: e-mail, browser notices, reminders, SMS codes

## How a message travels

1. The database writes a notice with `private.ride_notify`. The member always finds it under Notifications.
2. A trigger looks at `private.ride_notice_kinds` and at the choices of the member, and puts rows into `ride_deliveries`: one for the e-mail, one for each device.
3. The trigger wakes the Edge Function `send_ridemate_notices`. A job looks again every minute while something is still waiting.
4. The function records what the provider answered. Three minutes, an hour and a day later it asks Brevo whether the e-mail reached the mailbox.

A failed delivery never stops a booking. A message is tried up to 5 times. **RideMate Admin > Communication** shows the real records: "Handed over" is what the provider accepted, "In the mailbox" is what Brevo reported.

| Kind | Members can switch it off | Examples |
| --- | --- | --- |
| Always sent | No | Payment due, receipt, refund, settlement, cancelled or changed ride, no-show, decisions about documents, complaints or the account |
| Rides, chat | Yes | Seat requests, reminders, driver on the way, new message (never its text) |
| Offers and news | Off until the member switches it on | Promotions from the administrator |

At most 150 optional e-mails go out per day, because the free Brevo plan has a daily limit and ticket e-mails need their room. Always-sent e-mails do not count.

An e-mail holds the first name, booking number, time, amounts and a link. It never holds a document, a reason from a review, a chat text, a phone number or a full bank reference.

## Reminders

`private.run_ride_reminders()` runs at minutes 7, 22, 37 and 52. It works from 8 am to 9 pm Indian time; "leaving soon" also works at night.

| Reminder | When |
| --- | --- |
| Ride coming up | The day before |
| Ride leaving soon | About an hour before |
| Driver has not answered | While a seat request waits |
| Ride request ends | Shortly before it ends |
| Verification not finished, reviews waiting | Members and reviewers |
| Unread important notices | Once, by e-mail |
| Payment | After 1, 3 and 7 days, by the older job at 10:40 am |
| Documents that end | By the older job, twice a day |

Each reminder has a key, so a second run cannot send it twice. The result of each run, with errors, is in `ride_reminder_runs` and on the Communication page.

## Browser notices

Free, with the push services of the browsers. There is no account to open. The key pair was made by the function: the public half is in `ride_feature_flags`, the private half only in the Supabase vault. **Do not replace the pair**: every device would have to switch on again.

- Chrome, Edge, Firefox and Samsung Internet on Android and computers: work, also with the website closed, as far as the system lets the browser run.
- iPhone and iPad: only from iOS 16.4, and only after "Add to Home Screen".
- Private windows and some browsers: do not work. The page says so.

Signing out removes the device.

## Codes by SMS

Not connected. Reviewers confirm numbers with a call, and an unconfirmed number is never shown as confirmed. To connect it you need, all with costs or waiting time of your own:

1. An MSG91 account with credit.
2. A registration as sender under TRAI's DLT rules, with a header and an approved template that contains the variable `code`.
3. The secrets `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` in Supabase, Edge Functions, Secrets.
4. **RideMate Admin > Communication > Codes by SMS**: the switch works only when both secrets exist.

The code has 6 digits, works for 10 minutes and allows 5 tries. The database keeps only a hash.

## Unpaid rides

The rule that stops new paid bookings is off. A Super Admin can set the number of unpaid rides and the days under **Communication > Change rule**. Questioned bookings do not count, free rides stay open, and nobody is charged anything extra.

## Tests

```bash
npm run test:functions
```

```bash
node supabase/tests/ridemate_communication_pglite.mjs
```

`supabase/tests/private/notice_delivery.ts` runs the real sender against the private database.
