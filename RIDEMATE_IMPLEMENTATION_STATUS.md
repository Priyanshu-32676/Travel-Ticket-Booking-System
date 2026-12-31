# RideMate implementation status

Last updated: 1 January 2027 (IST). Branch: `main`. Describes everything up to the final polish before the launch.

## What is switched on

State of the live database on 31 December 2026, 19:55 IST:

| Switch | State |
| --- | --- |
| Joining, vehicles, documents | On |
| Offering, finding and requesting rides | **On.** Closed at 16:26 IST after the owner's brief, then switched on again by the reviewer account at 16:35 IST ("admin apprved"). |
| Seat bookings | **On.** Switched on again by the reviewer account at 16:49 IST. |
| Chat, live location | On, by the reviewer account at 16:41 IST. Never tested with two real phones. |
| Razorpay payments for rides | **Off**, by the administrator account at 19:21 IST. Mode: Sandbox. New bookings would be paid before the ride. |
| RideMate e-mails, browser notices | **On.** Codes by SMS are off: no provider. |
| Fuel prices | None entered. Until a Super Admin enters them, the limit per km (₹8 car, ₹2.50 two-wheeler) is used as the cost. |
| Fraud assistance | Off |
| Communities (colleges and workplaces) | Off |
| Nightly deleting of old records | Off. It only counts. |

**No real document is on record.** On 31 December 2026 the reviewer account marked all 10 legal requirements as documented, with the text "admin allow for right now for checking" and no document number, date or sender. The State licence has only "admin" as its reference. That is not an approval, so the developer did not switch Live payments on. The administrator account did it at 19:05 IST and went back to Sandbox at 19:21 IST. Two of the requirements lock a switch: the State licence or a written legal opinion (rides, bookings, live payments), and Razorpay's written approval (live payments). A switch that was already on stays on, but cannot be switched on again without them. The other eight are duties and advice, at the owner's request. See `docs/ridemate/COMPLIANCE_CHECKLIST.md`.

A Super Admin changes all of this in **RideMate Admin > Settings** and **State configuration**, without a developer. Every change goes to the audit log, with a reason if one is given, and shows the old and the new value. To stop rides at once, turn off "RideMate rides" or turn on maintenance mode.

A driver can publish only with an active membership, an approved vehicle, and an approved licence, RC and insurance. So the first rides appear only after reviewers have approved drivers.

## Status of each part

**Implemented and deployed**

- Identity: Aadhaar or another identity document, age check, phone check by a reviewer, approval, rejection with a reason, sending a corrected document, expiry reminders 30, 15, 7 and 1 days before.
- College students: student ID or college e-mail details, reviewed by a person. No partnership with any college exists.
- Drivers and vehicles: licence, registration certificate, insurance and current photos of the vehicle, separate queues for reviewers, a list of rides whose papers have run out, the same number plate used twice.
- Offer, find and request a ride; proposals from drivers with a meeting point; stops; seats counted for each part of the route.
- Start code, start, end, no-show, disputes decided by a reviewer, automatic closing 12 hours after the planned arrival.
- Trip link for family: first names only, position only during the ride.
- Clean-up job with a dry run, run history and job status for reviewers.
- Platform fee and all-India state list.
- Policy centre with 32 draft policies, a separate confirmation for every step, and a record of who confirmed which version.
- Complaints with evidence, dates and an answer; nine account actions with an appeal; insurance status; legal requirements.
- Central settings: cars, bikes, scooties, publishing, requests, bookings, chat, live location, maintenance, payments, time of payment, platform fee, cost limit, fraud assistance and its highest amount. Enforced in the database.
- Fraud assistance up to ₹1,000: built and switched off.

**Implemented, not yet proven in real use**

- Chat with Realtime, live location, camera upload, evidence files: need two real phones.
- Communities: need a real community that agrees.
- Automatic fare, payment after the ride, payments pages, manual UPI payout and accounts: work in Sandbox. One real payment was made Live on 31 December 2026: ₹27.20 by UPI, of which ₹21.00 went to the driver by hand and was recorded with its UTR. A refund, and a payment in Sandbox (no test keys are saved), have not been tried. See `docs/ridemate/CONTRIBUTION_PAYMENTS.md`.

**Partially implemented**

- Browser notices: encryption, signature and sending are tested against the standard and stand-in services. Not yet seen on a real phone.
- Accessibility: automatic checks pass at 7 widths. No test with a real screen reader.
- Location is shared only while the page is open. A website cannot do this reliably in the background.

**Blocked by others**

- Everything on the compliance checklist: licence or legal opinion, insurance, company registration, grievance officer, lawyer's review, Razorpay's written approval, tax advice, fraud budget.
- Checks of licences, registrations or Aadhaar with a government source. People review every document.
- SMS phone check: built and switched off. It needs an MSG91 account and a DLT-registered template. Until then a person calls each number.
- Map tiles for real traffic: see `docs/RIDEMATE_MAPS.md`.
- Leaked-password protection in Supabase: an owner setting that may need a paid plan.

**Not implemented**

- Automatic payouts and refunds (no Razorpay Route or RazorpayX, on purpose), WhatsApp Business messages, bookings while offline, native apps.

## What works

| Area | What works |
| --- | --- |
| Driver checks | A ride can be published only with an active membership, an approved vehicle, and an approved licence, RC and insurance that are valid on the travel date. If approval is withdrawn later, the ride disappears from search and cannot be booked. |
| Phone check | A reviewer confirms the member's phone and records how. Before this, nobody could become eligible. |
| Regions | Rides open state by state and by vehicle type. The admin area lists all 36 states and territories; one, several or all can change with one decision. |
| Offer a ride | Route line, distance, duration, luggage, AC, smoking, pets, notes, instant booking or manual approval. Up to 3 stops. Repeat a ride on up to 14 dates, and cancel the whole series at once. A published ride can be reopened to change route, stops or vehicle while nobody has asked for a seat. With passengers on board the time can move by a few minutes, and they are told. |
| Find a ride | Matches people along part of a route, in the right direction, up to 20 km away. Results say why they matched. Exact places, surnames and number plates stay hidden. |
| Request a ride | Drivers with a matching published ride see the passenger's first name, time, seats and rough distance from the route, never the places. They can invite the passenger, up to 20 a day. |
| Saved places | Up to 5 for each member, private to them. |
| Addresses and routes | The website asks the `ridemate_geo` Edge Function, which holds the Geoapify key. See "Address search" below. |
| Booking | Request, accept, decline, cancel, expire, no-show, complete. Seats are counted per section of the route. Retries cannot double book. |
| Ride start | 6-digit code. Only a salted hash is stored. Valid for 30 minutes, 5 attempts, cannot be reused. |
| Chat | Only the two people on a booking. Rate limited. Closes after the ride. Removed after 90 days by the clean-up job. |
| Live location | Driver opts in. Confirmed passengers only. Last position only, no history. Shows "Not live" after 60 seconds without an update. |
| Safety | Call 112, share trip text, private emergency contacts, reports with a reference number, blocking. |
| Ratings | One per person after a completed ride. Shown when both have rated, or after 7 days. Reviewers can hide or restore one with a reason. |
| Member approval | A member can be approved only after a reviewer approves their identity and age document. |
| Install | The site can be added to a phone's home screen and shows a plain page when offline. |
| Admin | Metrics, Geoapify usage, rides, safety reports, member suspension, feature switches, states, phone confirmation. Changes to switches, states, rides and reports need a reason and are written to an audit log. |

## Phase 2: new design and dashboards

All RideMate screens share one design system, `src/components/ridemate/ui.jsx`: buttons, fields, cards, dialogs, bottom sheets, skeletons, empty and error states. One layout, `RideMateLayout.jsx`, holds the header, the phone navigation and the passenger/driver switch.

| Screen | Address | What it shows |
| --- | --- | --- |
| Homepage | `/ridemate` | Search, offer, request, popular routes from real rides, safety, verification, joining |
| Passenger dashboard | `/customer/ridemate` | Next trip, active ride, requests, invitations, history, saved places and routes |
| Driver dashboard | `/customer/ridemate/drive` | What is still missing to drive, expiring papers, seat requests, rides, passengers who match |
| Account | `/customer/ridemate/account` | Profile, checks, saved places and routes, reviews, blocked members, UPI details |
| Find | `/customer/ridemate/find` | Filters, sorting, map or list |
| Offer | `/customer/ridemate/offer` | Guided steps with a live summary and map |
| Request | `/customer/ridemate/request` | Preferences, status, invitations to accept or decline |
| Booking | `/customer/ridemate/bookings/:id` | Timeline, start code, last real position, GPS accuracy, distance left, messages, safety |
| Messages, notifications | `/customer/ridemate/messages`, `/notifications` | Unread counts, quick replies, "Try again" when a message is not sent |
| Join, verification, vehicles, safety | under `/customer/ridemate/` | Checklist, reasons for rejection, sending a corrected document |
| Admin | `/admin/ridemate` | Overview, queues, member view with document preview, lists with search and dates, safety reports, map credits, states, settings, audit log |

**Database.** `20270108090000_ridemate_dashboards.sql` adds read functions, `ride_saved_routes`, and notices for review decisions. `20270108100000_ridemate_document_upload_access.sql` gives the upload function its table access. Both are applied to production and delete no data.

**Maps.** See `docs/RIDEMATE_MAPS.md` for the tile provider options.

## Phase 3: database, functions and speed

| Migration | What it does |
| --- | --- |
| `20270109090000_ridemate_verification.sql` | Verification rules, corrected documents, expiry |
| `20270110090000_ridemate_rides.sql` | Rides, requests, proposals, disputes, trip links, communities |
| `20270110100000_ridemate_visitor_flag.sql` | Visitors can read one more switch (repair) |
| `20270111090000_ridemate_cleanup.sql` | Nightly clean-up, run history, automatic closing |
| `20270112090000_ridemate_platform_fee.sql` | Platform fee, many states at once |
| `20270113090000_ridemate_payment_sync.sql` | Asks Razorpay about open payments every 5 minutes |

All are applied to production. After each one the fingerprint of every ride function in production was equal to the tested private database.

Scheduled jobs: close and expire rides (every 15 minutes), document expiry (twice a day), map cache (hourly), payment check with Razorpay (every 5 minutes, only when something is open), payment reminders (10:40 IST), ride and answer reminders (every 15 minutes), sending of e-mails and browser notices (every minute, only when something waits), clean-up (02:40 IST), picture clean-up (02:50 IST, only when deleting is on).

**Speed on the live website** (phone size, processor slowed 4 times, middle of 3 runs)

| Page | Measure | Before | After |
| --- | --- | --- | --- |
| `/ridemate` | First content | 484 ms | 384 ms |
| `/ridemate` | Largest content | 1,320 ms | 968 ms |
| `/` | First content | 696 ms | 316 ms |
| `/` | Largest content | 888 ms | 724 ms |
| `/` | Download | 533 kB | 400 kB |

Layout shift is 0 on both. Nobody has measured the website with thousands of visitors at the same time.

## Phase 4: limited service, policies and complaints

| Part | Where |
| --- | --- |
| Policies | `/ridemate/policies`. Texts in `src/content/ridemate/*.md`, version `2027-01-01-draft-5`. How to change them: `docs/ridemate/LEGAL_DRAFTS.md` |
| Confirmations | Joining, driver rules, vehicle, publishing, repeating, booking, accepting an offer, paying, complaining. The record is valid for one hour and one step, and cannot be changed later. |
| Complaints, decisions, appeals | Safety Centre for members. RideMate Admin > Safety reports, Asked to look again, and the member sheet. |
| Fraud assistance, legal requirements | RideMate Admin |
| Database | `20270114090000_ridemate_policies.sql`, applied to production. It only adds. |
| Function | `ridemate_evidence`, deployed. Files are private, and every time a reviewer opens one it is recorded. |

After the migration every ride function in production was equal to the tested private database. Two ticket payment functions differ only in their line endings.

## Phase 5: messages and reminders

Details, limits and set-up: `docs/ridemate/COMMUNICATION.md`. Migration: `20270119090000_ridemate_communication.sql`.

| Part | State |
| --- | --- |
| Notices on the website | 47 kinds, unread counts, links, mark one or all as read, no duplicates |
| E-mail | With the existing Brevo account. 36 kinds, no documents or private reasons. At most 150 optional e-mails a day. |
| Browser notices | Free, without a new account. A member switches each device on. iPhone only from the home screen. |
| Choices | Rides, chat, e-mail, browser, offers. Payments, cancellations and decisions are always sent. Offers are off until the member wants them. |
| Reminders | Coming up, leaving soon, answer missing, request ending, verification, unread. Older ones stay: payment on day 1, 3 and 7, documents that end. |
| Sharing | WhatsApp opens with a ready text, also for saved emergency contacts. The member sends it. The trip link still ends by itself and can be stopped. |
| Invitations | One link per member, no reward. The inviter sees a number, no names. |
| Driver did not come | The passenger can say so after the waiting time. A person looks at it, and the driver can answer. |
| Unpaid rides | Shown to the member and the administrator. The rule that stops new paid bookings is off. |
| Administration | **RideMate Admin > Communication**: real delivery records, failures with "Send again", jobs, unpaid rides, choices in numbers, announcements |

## Phase 7: load, faults, security and health

Details: `docs/ridemate/LOAD_AND_SCALING.md`, `docs/ridemate/RECOVERY.md`, `docs/ridemate/DEVICE_CHECKLIST.md`, `docs/RIDEMATE_MAPS.md`.

| Part | Result |
| --- | --- |
| Load, on a private copy with 4 processors | Up to 500 members at the same time without an error (95 % of answers within 0.25 s). At 1,000: 4.5 % errors. **The live server is smaller (free plan) and was never load-tested**, so these numbers are not a promise for it. |
| Speed | Ride search 3.8 s before, 0.2 s after, with 5,000 invented members. The other lists 0.6 to 1.2 s before, under 0.1 s after. Migration `20270120090000_ridemate_speed.sql`. |
| Live pages | 200 members at once is the limit of the free plan. Further pages ask every 15 seconds instead. |
| At the same moment | 17 of 17: last seat, double payment, double payout, double start and others |
| Payment with a stand-in for Razorpay | 6 of 6: failure, second try, lost browser, false signature, smaller amount, refund in parts |
| Live position and chat in two browsers | Works, also after a lost connection. The last step (a third member who must not hear anything live) has not finished a run; the same rule is proven by the security test. |
| Browser notices, e-mails | Chromium: 4 of 4. E-mails: retry, size, links and blocked devices tested with a stand-in for Brevo. |
| Security | 9 of 9 attacks refused. No known weakness in the packages. No secret in the website or in the history of GitHub. |
| **RideMate Admin > System health** | Database, functions, jobs, limits, waiting money, failed messages, with what to do. Red problems go to the Super Admins, at most once a day each. Migration `20270123090000_ridemate_health.sql`. |

Faults found and repaired in Phase 7:

- Slow search and lists with many members.
- The passenger page noticed a lost connection only after more than 35 seconds, and did not fetch what was missed.
- "Live" went out while the driver stood still, because the phone sent no new position.
- An e-mail was given up for ever when the account service had a short failure.
- After closing a dialog the keyboard was at the start of the page again.
- Some links were too small for a thumb.
- After a new version, a missing file answered with the home page instead of "not found".

### Still to test, with people

1. The ride with two real phones, step by step: `docs/ridemate/DEVICE_CHECKLIST.md`.
2. Browser notices on a real Android phone, an iPhone, Edge and Firefox. E-mails in Gmail and Outlook.
3. A Sandbox payment, a failure and a refund with Razorpay's own test keys. They are not saved yet.
4. TalkBack and VoiceOver.
5. A first back-up of the real database, and one practice of the recovery.

## Phase 8: security before the launch

Details: [SECURITY.md](SECURITY.md), [checklist before launch](docs/ridemate/PRE_LAUNCH_SECURITY_CHECKLIST.md), [incidents](docs/ridemate/INCIDENT_RESPONSE.md), [privacy and retention](docs/ridemate/PRIVACY_AND_RETENTION.md), [back-ups](docs/ridemate/RECOVERY.md).

| Part | Result |
| --- | --- |
| Website | Security headers and a content policy, checked on the live address |
| Database | Unneeded rights of visitors and members removed on the whole platform. `20270124090000`, `20270125090000`, `20270126090000` |
| Administrators | Authenticator app, 10 recovery codes, "confirm that it is you" before money, rights and settings. The rule for everybody is **off** until the owner has set up an app |
| Sensitive values | UPI IDs and licence numbers sealed one by one (AES-256-GCM), keys in the Supabase Vault, change of the key built and tested |
| Files | Camera data removed, dangerous PDFs refused, permission checked before a file is stored |
| Misuse | Daily limits for each account and action |
| Watching | System health shows security numbers, warns at 70, 85 and 95 % of each measurable limit, and tells an administrator about a sign-in from a new browser |
| Own data | A member downloads it or asks for its deletion; a Super Admin deletes it with a plan first |
| Back-up | `scripts/backup.mjs`: one encrypted file, read back, loaded into an empty private database, everything compared. **Not yet made of the real project** |
| GitHub | Actions pinned, CodeQL, Dependabot, no production secrets in CI |

Found: nothing critical or high. One of medium weight (a file was stored before the permission of the staff member was checked) and several of low weight, all repaired. No outside penetration test was done, and passing tests do not prove that nothing is left.

Not tested: real phones, a real authenticator app on the live website, a restore into a real Supabase project.

## Final polish before the launch

Covers the whole website, not only RideMate. Pull requests 76 and 78.

| Part | State |
| --- | --- |
| Train | Unchanged: request, quotation, payment, ticket by hand. |
| Flight | Same way as train, with cabin, time of day, stops, baggage, flight details in the quotation, a new price that the customer must accept, and quotations that expire by themselves. |
| Bus | Coming soon. A Super Admin opens it in **Admin > Settings**; people on the list are told once. The database refuses bus requests while it is closed. |
| Dashboard and home page | Train, flight, bus, bike pooling and car pooling side by side. |
| Finished pages | The build writes home, services, bus, about, contact and RideMate as complete pages (`src/prerender.jsx`, `vite.config.js`). Everything else starts from `app.html`. |
| Motion | One set of lengths and curves in `src/index.css`. Only position and opacity move. Scenes stop outside the screen, and everything stands still with "reduce motion". No library was added. |
| Payment mark | Drawn only for a payment that the database holds as verified. |
| Search engines | Title, description, address and preview for each public page (`src/utils/seo.js`), sitemap, robots.txt. Private pages say "noindex". |
| Own domain, robot check | Prepared, not switched on: `docs/CUSTOM_DOMAIN_AND_CAPTCHA.md`. |

Home page, Lighthouse mobile, middle of 3 runs on the same computer, before and after: performance 87 and 92 to 95, first text 2.2 s and 0.9 to 1.5 s, layout shift 0 and 0. The calculated time of the largest picture went from 3.4 s to 3.0 to 3.3 s, so the target of 2.5 s is **not** reached in that calculation. The main program is 148 KB compressed (144 KB before).

Live check on 1 January 2027: all public pages at 320, 390, 768 and 1440 pixels, without overflow. The one message in the browser's console comes from a script that Netlify's free plan adds and our policy blocks.

Not measured: real phones, and the time a page needs to answer a tap (INP), which needs real visitors.

## Central settings

`20270115090000_ridemate_admin_control.sql` adds the switches, the Super Admin mark and the time of payment. It switches nothing on or off and deletes nothing.

`20270116090000_ridemate_payment_mode.sql` separates the payment switch from the choice between Sandbox (test money, chosen testers, no approval) and Live. See `docs/ridemate/CONTRIBUTION_PAYMENTS.md`.

What no switch changes, with reasons shown in Settings: fraud assistance of at most ₹1,000 (published policy), no profit for drivers (permit under the Motor Vehicles Act), 14 rides in 7 days (published policy, Maharashtra's rules), cars only in Maharashtra, and checked driver papers.

## Automatic fare

`20270118090000_ridemate_automatic_fare.sql` adds the calculation. It deletes nothing and switches nothing on or off.

- **Cost** = road distance ÷ mileage × fuel price, and never more than the limit per km. **Average** = cost ÷ everyone in the vehicle, the driver too. The driver chooses between 15% below and 15% above it (Settings), and never more than an equal share if only one passenger comes.
- **After the ride** the share is worked out again for each part of the route from the people who really travelled. The passenger pays the lower of this and the agreed amount. The driver bears the rest.
- **Toll** is in no amount. The pages say that everyone in the vehicle shares it equally (the owner's decision).
- **Fees:** car 20%, bike 8%, scooty 8%, ₹2 for each booking, tax 0% until an accountant says otherwise. All in Settings.
- **Payment:** notice when the ride is completed, reminders after 1, 3 and 7 days, no payment while a booking is questioned. Nothing is taken without the passenger.
- **Pages:** `/customer/ridemate/payments` for passengers (due, paid, receipt, refund) and drivers (due, sent, UTR); RideMate Admin > Payments with the driver's UPI ID, copy buttons, UTR and accounts.

Details: `docs/ridemate/CONTRIBUTION_PAYMENTS.md`.

## Address search

- The browser never contacts Geoapify and holds no Geoapify key. `ridemate_geo` accepts only address search, address lookup and road routes inside India, only from the exact website address. Other fields, other places and other websites are refused.
- **Limits:** visitor 30 requests a minute and 200 credits a day; member 40 and 400; one network 120 and 1,000; everyone 240 and 2,700. Visitors together can use 1,500 a day, so members keep a share. Geoapify's free plan allows 3,000 a day.
- **Caching:** address searches 30 days, routes 3 days, address lookups 1 day. If a limit is reached, an older saved answer is used when there is one.
- **Usage:** **RideMate Admin > Settings**. Reviewers get a notice at 2,160 credits. Credits for routes are an estimate, so compare them with the Geoapify account.
- **Origin check:** a script can send any `Origin` header, so this check stops other websites, not scripts. The limits above stop scripts.
- **Geoapify's own allowed list** is a pattern without a fixed start or end, and dots match any character. Tested on the real API: `https://yatrasetu-travels.netlify.app.evil.com` and `https://yatrasetu-travelsXnetlify.app` were accepted, and so was a request with no `Origin`. `^https://yatrasetu-travels\.netlify\.app$` should close the lookalike gap, but it has not been tried and cannot stop requests with no `Origin`. The server-side key makes this list unnecessary.

**Key rotation.** On 31 December 2026 the Supabase secret `GEOAPIFY_API_KEY` was replaced with a new key, `yatrasetu-server`, that was never in the website or in Git. The function confirmed that it had started without the old key, and new searches, address lookups and routes then worked. Nothing in the website, the functions or the repository uses the old key (ending `4c27`) any more.

The owner then deleted the old key in Geoapify and `VITE_GEOAPIFY_API_KEY` in Netlify. Geoapify now answers 401 to the old key, and the website still works.

To rotate again: create a new key with no allowed origins, save it as `GEOAPIFY_API_KEY`, search for a place that nobody has searched for before (saved answers do not use the key), and only then delete the previous key.

## Test results

| Kind | Check | Result |
| --- | --- | --- |
| Stand-in backend | Unit tests (`npm test`) | 250 of 250 |
| Stand-in backend, real browser | Browser tests (`npm run test:e2e`) | 54 of 54: every screen at 320 to 1440 px, accessibility, journeys |
| Stand-in services | Edge Functions (Deno) | 77 of 77 |
| Real SQL, in memory | Database tests (`npm run test:db`) | All suites passed, with checks for every new switch, the Super Admin rule and both times of payment |
| Real PostgreSQL | Parallel booking (`npm run test:db:ridemate:parallel`) | 17 of 17 |
| Private backend with real sign-in, database and storage | `supabase/tests/private/`: upload of fictional documents (20 steps), registration and review in the browser (8 steps), a full ride with complaint, assistance, appeal and withdrawal of the legal basis, a ride with payment, the real sender with 19 e-mails and a browser notice | Passed. Address service and GPS are simulated, and there is no Realtime. |
| Production | 10 pages at 7 widths after Phase 4; the evidence function refuses visitors; visitors can call only two ride functions | Passed |
| Real phones | GPS, camera, Realtime chat | **Not done** |
| Production with a signed-in member | Document upload, a full ride | **Not done.** Only the private backend was used. |

**Security test (Phase 3):** 39 tables have no open access, and 35 staff functions refuse a member. Visitors can call two ride functions: popular routes, and a trip link they were given.

## Security findings

- Fixed: `publish_ride` did not check licence, RC, insurance or departure time.
- Fixed: a finished ride could be cancelled, and with an empty reason.
- Fixed: a suspended driver's rides stayed open. They are now cancelled and passengers are told.
- Fixed: the route line came from the driver's browser. The database now uses the route that the server fetched.
- Fixed: routes over 5,000 points, such as Delhi to Chennai, were refused.
- Fixed: a member could be approved without an approved identity document.
- Fixed: on phones, Netlify's badge covered the button that confirms a map place.
- Fixed: the Geoapify key was public in the website's code. The server now uses a new key that was never public, and the old key is deleted.
- Fixed: no member could upload a document. The upload function had no access to two tables, so it always answered "Document review is paused". It now has only the columns it needs, and a test runs under its real role.
- Fixed: a rejected member could not send a corrected document.
- Fixed: saved places of one account could show for the next person on the same browser.
- Fixed: the website waited for ever when an address request got lost. It now stops after 15 seconds and says so.

- Fixed: visitors saw a refused request on `/ridemate` after a new switch was added.
- Fixed before it went live: visitors had no permission to read the new switch for fraud assistance, which would have broken `/ridemate` for them.
- Fixed: a ride that nobody ended could not be closed by the system.
- Fixed: "Share my location" was offered before the server allowed it.
- Fixed: the address service gave an old state name for some places, such as one in Hyderabad. The state is now corrected by PIN code.

## Open points

1. Rules for shared rides in each state, insurance cover, and a licence if a platform fee is charged. See `docs/ridemate/COMPLIANCE_CHECKLIST.md`.
2. Someone who reviews documents and reads safety reports every day. One reviewer is set up. Nobody watches reports round the clock; the app tells people to call 112.
3. The two-phone test.
4. A map tile provider.
5. Back-ups: the free plan makes none. Make one every week with `scripts/backup.mjs`, or choose the Pro plan. See `docs/ridemate/RECOVERY.md`.
6. How long documents are kept. After that, switch the nightly deleting on.
7. Payments: the first real payment and payout worked. Check a refund. Before Live is switched on again, replace the placeholder texts by the real documents.

## Later

Payments and platform fee in real use, payouts and refunds without manual steps, driver earnings, SMS check, first partner community, an app for location in the background.

## External services

| Service | Used for | Needed |
| --- | --- | --- |
| Supabase | Database, sign-in, storage, Realtime | Already in use |
| Geoapify | Address search and road routes | Supabase secret `GEOAPIFY_API_KEY` |
| Map tile provider | Map background | OpenStreetMap's public server for now. It needs no key. |
| Brevo | E-mails for tickets and RideMate | Already in use |
| Push services of the browsers | Browser notices | Free, no account |
| MSG91 | Codes by SMS | Optional, not connected: `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` |
