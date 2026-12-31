# RideMate implementation status

Last updated: 31 December 2026 (IST). Branch: `main`.

**Registration is open. Rides are closed.** On 31 December 2026 the owner asked to keep rides and payments off until the safety and legal requirements are met. Public rides, bookings, chat, live location and payments are switched off in the database, and no state is open. The website says so on every RideMate page. Members can still join, add a vehicle and upload documents.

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

### Speed

Pixel 7 size, processor slowed 4 times, middle of 3 runs. "Local" also uses a slow 4G connection.

| Page | Measure | Before | After |
| --- | --- | --- | --- |
| `/ridemate`, local | First content | 1,356 ms | 1,312 ms |
| `/ridemate`, local | Largest content | 2,196 ms | 2,692 ms |
| `/ridemate`, local | Layout shift | 0.223 | 0 |
| `/ridemate`, local | JavaScript | 219 kB | 191 kB |
| `/`, local | Largest content | 3,532 ms | 3,464 ms |
| `/`, local | JavaScript | 157 kB | 142 kB |

The largest item on `/ridemate` is now a picture instead of text, so it finishes about half a second later on slow connections.

## Completed (built and tested in this repository)

| Area | What works |
| --- | --- |
| Driver checks | A ride can be published only with an active membership, an approved vehicle, and an approved licence, RC and insurance that are valid on the travel date. If approval is withdrawn later, the ride disappears from search and cannot be booked. |
| Phone check | A reviewer confirms the member's phone and records how. Before this, nobody could become eligible. |
| Regions | Rides open state by state and by vehicle type. No state is open by default. |
| Offer a ride | Route line, distance, duration, luggage, AC, smoking, pets, notes, instant booking or manual approval. Up to 3 stops. Repeat a ride on up to 14 dates, and cancel the whole series at once. The time of a published ride can change while nobody has asked for a seat. |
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

## Partial

| Area | What is missing |
| --- | --- |
| Notifications | In-app only. No email, SMS or push. |
| Accessibility | Automatic checks (axe, WCAG 2.1 A and AA) pass on every RideMate screen at 390 and 1440 px. No test with a real screen reader. |
| Editing | The route and vehicle of a published ride cannot change. The driver cancels and publishes again. |

## Not built

- Automatic payouts and refunds, and a driver earnings page. Petrol and toll payments are deployed but switched off: see `docs/ridemate/CONTRIBUTION_PAYMENTS.md`. The legal position on taking money in private vehicles is unresolved, so the pilot stays free.
- College and community rides. They need partner colleges.
- Ride emails. They would share the Brevo daily limit with railway ticket emails, so the owner must agree first.
- Working offline. Only a message is shown.
- Analytics beyond the admin counts.
- SMS phone verification.
- Automatic checks of licences or RCs with a government source. People review every document.

## Blockers before rides can go live

1. **Legal advice** on private vehicles, pillion passengers and insurance in each state. See `docs/ridemate/` and `docs/ridemate/LEGAL_DRAFTS.md`.
2. **Switch rides on and open a state.** In **RideMate Admin > Settings**, a reviewer turns on public rides, bookings, chat and live location, then opens a state and records the legal basis.
3. **Someone who reviews documents and reads safety reports daily.** One designated reviewer is set up. Document upload is now open on the website.
4. **A map tile provider.** The maps still use the public OpenStreetMap tile server, which is not meant for production traffic. `docs/RIDEMATE_MAPS.md` compares the options.
5. **A test on staging with real phones**: Realtime chat, location sharing and document upload.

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

## Migration

`supabase/migrations/20270104090000_ridemate_bookings_and_safety.sql`

- Adds 11 tables, 3 feature switches and 4 ride columns. It deletes no data and drops no table or column.
- Replaces `publish_ride`, `update_ride`, `cancel_ride`, `get_ride_details`, `get_matching_rides` and `expire_outdated_rides`.
- Removes client access to `search_rides`, which the website did not use and which ignored blocked members.
- `get_matching_rides` has a new result shape. The older website never calls it while ride pages are paused, so deploy this branch before you switch rides on.
- **Production:** applied in one step without a staging run or a separate backup, after a trial on a local copy of the production schema. Afterwards the ride functions, columns, constraints, indexes, policies and table grants matched this repository, and counts of existing bookings, payments and tickets were unchanged.

Later migrations: `20270106090000_ridemate_contributions.sql`, `20270107090000_ridemate_geo.sql`, `20270107100000_ridemate_requests_and_series.sql`, `20270108090000_ridemate_dashboards.sql` and `20270108100000_ridemate_document_upload_access.sql`. All are applied to production.

## Test results

| Check | Result |
| --- | --- |
| Unit tests (`npm test`) | 158 of 158 passed |
| Browser tests (`npm run test:e2e`) | 33 of 33 passed: the public site, every RideMate screen at 320, 360, 390, 430, 768, 1024 and 1440 px, accessibility, and 8 member and admin journeys. RideMate screens use a stand-in backend with sample data. |
| Database tests (`npm run test:db`) | Passed: refunds, payments, RideMate foundation, RideMate bookings, RideMate payments, address search |
| Edge Functions (Deno) | 36 of 36 passed, 10 of them for `ridemate_geo` |
| Live website, desktop and phone size | Passed: current location, address search, map pin, route, stops, distance, duration, arrival time, no direct Geoapify calls. The 31st request in a minute was refused. Invented IP headers did not avoid the limit. |
| Parallel booking (`npm run test:db:ridemate:parallel`, real Postgres 16) | Passed. 24 people booking at the same moment never exceeded 2 seats on any section. |
| Lint and build | 0 errors, 2 old warnings. Build succeeds. |
| Search speed, 10,000 rides, 4 CPU cores | 15 ms average with 1 client; 79 ms and 253 searches a second with 20 clients |

GitHub runs all of these on every pull request and on `main` (`.github/workflows`).

On production, only checks that leave nothing behind were run: the reviewer can open the admin functions, visitors and customers cannot, search returns nothing, and the upload function can save a document (tested, then undone).

**Not tested:** a full ride on a real Supabase project, Realtime delivery, real GPS, and 1,000 or more people at once. Ride pages were checked in a browser with sample data only.

The refund database test used to fail between 00:00 and 05:30 IST because it compared a UTC date with an Indian date. The test is fixed. The refund code was correct.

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

## External services

| Service | Used for | Needed |
| --- | --- | --- |
| Supabase | Database, sign-in, storage, Realtime | Already in use |
| Geoapify | Address search and road routes | Supabase secret `GEOAPIFY_API_KEY` |
| Map tile provider | Map background | OpenStreetMap's public server for now. It needs no key. |
| SMS provider | Phone verification | Optional, not connected |
