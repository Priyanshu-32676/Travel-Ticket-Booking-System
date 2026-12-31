# RideMate implementation status

Last updated: 31 December 2026 (IST). Branch: `main`.

**The website and switches are live, but no state is open yet, so no ride can be published.** Rides, bookings, chat and live location were switched on at the owner's request on 31 December 2026 (IST). Petrol and toll payments are off. The blockers below that are still open were not closed first.

## Completed (built and tested in this repository)

| Area | What works |
| --- | --- |
| Driver checks | A ride can be published only with an active membership, an approved vehicle, and an approved licence, RC and insurance that are valid on the travel date. If approval is withdrawn later, the ride disappears from search and cannot be booked. |
| Phone check | A reviewer confirms the member's phone and records how. Before this, nobody could become eligible. |
| Regions | Rides open state by state and by vehicle type. No state is open by default. |
| Offer a ride | Route line, distance, duration, luggage, AC, smoking, pets, notes, instant booking or manual approval. Repeat a ride on up to 14 dates. |
| Find a ride | Matches people along part of a route, in the right direction, up to 20 km away. Results say why they matched. Exact places, surnames and number plates stay hidden. |
| Booking | Request, accept, decline, cancel, expire, no-show, complete. Seats are counted per section of the route. Retries cannot double book. |
| Ride start | 6-digit code. Only a salted hash is stored. Valid for 30 minutes, 5 attempts, cannot be reused. |
| Chat | Only the two people on a booking. Rate limited. Closes after the ride. Removed after 90 days by the clean-up job. |
| Live location | Driver opts in. Confirmed passengers only. Last position only, no history. Shows "Not live" after 60 seconds without an update. |
| Safety | Call 112, share trip text, private emergency contacts, reports with a reference number, blocking. |
| Ratings | One per person after a completed ride. Shown when both have rated, or after 7 days. |
| Admin | Metrics, rides, safety reports, member suspension, feature switches, states, phone confirmation. Changes to switches, states, rides and reports need a reason and are written to an audit log. |

## Partial

| Area | What is missing |
| --- | --- |
| Request a ride | Saved for the passenger, but drivers cannot see requests. The page says so. |
| Notifications | In-app only. No email, SMS or push. |
| Recurring rides | Repeats create separate rides. There is no single series to edit or cancel. |
| Editing | A published ride's time, route and vehicle cannot be edited. The driver cancels and publishes again. |
| Moderation | Reviews can be hidden in the database (`ride_reviews.is_hidden`), but there is no admin screen for it. |
| Member approval | Approving a member does not force the reviewer to approve an identity document first. The screen asks for confirmation only. |

## Not built

- Automatic payouts and refunds, and a driver earnings page. Petrol and toll payments are deployed but switched off: see `docs/ridemate/CONTRIBUTION_PAYMENTS.md`. The legal position on taking money in private vehicles is unresolved, so the pilot stays free.
- Intermediate stops in the offer form, saved places, and college or community rides.
- PWA install and offline support.
- Analytics beyond the admin counts.
- SMS phone verification.
- Automatic checks of licences or RCs with a government source. People review every document.

## Blockers before rides can go live

1. **Legal advice** on private vehicles, pillion passengers and insurance in each state. See `docs/ridemate/` and `docs/ridemate/LEGAL_DRAFTS.md`.
2. **Open a state.** On 30 December 2026 the owner asked for everything to go live. The website is deployed, and rides, bookings, chat and live location are switched on (set directly in the database, so there is no `ride_admin_audit` entry). No state is open yet, so no ride can be published. A reviewer opens one in **RideMate Admin > Settings** and records the legal basis.
3. **Someone who reviews documents and reads safety reports daily.** One designated reviewer is set up. Document upload is now open on the website.
4. **A map tile provider.** The maps still use the public OpenStreetMap tile server, which is not meant for production traffic.
5. **Watch Geoapify usage.** On 31 December 2026 the production key was limited to `https://yatrasetu-travels.netlify.app`. Checked live: address search, current location, map pins and routes work there, and other websites, deploy previews and `localhost` get 401. Two limits of this protection: Geoapify still accepts requests with no `Origin` header, and domains that only start with our address (such as `yatrasetu-travels.netlify.app.example.com`). A browser key cannot be hidden, so check usage in the Geoapify account. Use a separate key for local development and previews. Do not put the key in `netlify.toml`.
6. **A test on staging with real phones**: Realtime chat, location sharing and document upload.

## Migration

`supabase/migrations/20270104090000_ridemate_bookings_and_safety.sql`

- Adds 11 tables, 3 feature switches and 4 ride columns. It deletes no data and drops no table or column.
- Replaces `publish_ride`, `update_ride`, `cancel_ride`, `get_ride_details`, `get_matching_rides` and `expire_outdated_rides`.
- Removes client access to `search_rides`, which the website did not use and which ignored blocked members.
- `get_matching_rides` has a new result shape. The older website never calls it while ride pages are paused, so deploy this branch before you switch rides on.
- **Production:** applied in one step without a staging run or a separate backup, after a trial on a local copy of the production schema. Afterwards the ride functions, columns, constraints, indexes, policies and table grants matched this repository, and counts of existing bookings, payments and tickets were unchanged.

## Test results

| Check | Result |
| --- | --- |
| Unit tests (`npm test`) | 146 of 146 passed |
| Browser tests (`npm run test:e2e`) | 11 of 11 passed. They cover the public site, not the ride pages. |
| Database tests (`npm run test:db`) | Passed: refunds, payments, RideMate foundation, RideMate bookings, RideMate payments |
| Parallel booking (`npm run test:db:ridemate:parallel`, real Postgres 16) | Passed. 24 people booking at the same moment never exceeded 2 seats on any section. |
| Lint and build | 0 errors, 2 old warnings. Build succeeds. |
| Search speed, 10,000 rides, 4 CPU cores | 15 ms average with 1 client; 79 ms and 253 searches a second with 20 clients |

On production, only read-only checks were run: the reviewer can open the admin functions, a customer cannot, and search returns nothing.

**Not tested:** a full ride on a real Supabase project, Realtime delivery, PostgREST, Edge Functions, real GPS, and 1,000 or more people at once. Ride pages were checked in a browser with sample data only.

The refund database test used to fail between 00:00 and 05:30 IST because it compared a UTC date with an Indian date. The test is fixed. The refund code was correct.

## Security findings

- Fixed: `publish_ride` did not check licence, RC, insurance or departure time.
- Fixed: a finished ride could be cancelled, and with an empty reason.
- Fixed: a suspended driver's rides stayed open. They are now cancelled and passengers are told.
- Open: the route line comes from the driver's browser. The server checks it against the start, end and length, but does not recalculate it.
- Open: member approval without an approved identity document (see Partial).

## External services

| Service | Used for | Needed |
| --- | --- | --- |
| Supabase | Database, sign-in, storage, Realtime | Already in use |
| Geoapify | Address search and road routes | `VITE_GEOAPIFY_API_KEY`, limited to your domain |
| Map tile provider | Map background | Not chosen |
| SMS provider | Phone verification | Optional, not connected |
