# RideMate bookings: architecture and deployment

## How it fits together

- The website calls database functions (RPCs). Browsers cannot read or write the booking tables directly.
- Direct reads are limited to chat messages, the live position, a member's own notifications and own emergency contacts, all behind row level security.
- Realtime carries new messages, position changes and notifications. The page then loads the booking again.
- Admin functions check the `ride_reviewers` list on every call. The `admin` role alone is not enough. Settings, States and Legal requirements need `is_super_admin = true` in the same list; other reviewers can read them.

### Seats on part of a route

Each booking stores where it starts and ends as a fraction of the route (0 is the start, 1 is the end). Two bookings share a seat if their sections do not overlap. Every booking locks the ride row first, so two people cannot take the last seat together.

### Booking states

`REQUESTED` → `CONFIRMED` → `DRIVER_ARRIVED` → `IN_PROGRESS` → `COMPLETED`

Other endings: `REJECTED`, `EXPIRED`, `CANCELLED_BY_DRIVER`, `CANCELLED_BY_PASSENGER`, `NO_SHOW`. The only way into `IN_PROGRESS` is the passenger's code.

## Deployment order

On production, steps 3, 4, 5, 7 and 8 are done (30 December 2026). Step 6 is still open: until a state is opened, no ride can be published. Steps 1 and 2 were not done.

1. Back up the database.
2. Apply the migration to staging. Run through one full ride with two test accounts.
3. Apply it to production, then deploy the website. All ride switches are still off at this point.
4. Add reviewers to `ride_reviewers`. Set `is_super_admin` for the owner only.
5. Schedule `select public.expire_outdated_rides();` every 15 minutes with the service role (for example with Supabase Cron).
6. After legal sign-off, open one state in **RideMate Admin → Settings** and record the basis.
7. Switch on rides, then bookings, chat and live location, one at a time.
8. Set `VITE_RIDEMATE_ENROLLMENT_ONLY=false` and deploy again.

**To stop quickly:** turn on Maintenance mode in RideMate Admin. Members can still send safety reports, end a ride and cancel.

## Running the parallel test

It needs a throwaway local Postgres with PostGIS. It refuses any host that is not local.

```bash
RIDEMATE_TEST_PG="-h /path/to/socket -U postgres" npm run test:db:ridemate:parallel
```

## Usage estimates

These are planning assumptions, not measurements: a tenth of members are active on a given day, and each makes 3 searches, half a booking and 10 chat messages.

| Members | Searches a day | Map and address calls a day (about 8 per search) | Messages a day |
| --- | --- | --- | --- |
| 100 | 30 | 240 | 100 |
| 1,000 | 300 | 2,400 | 1,000 |
| 5,000 | 1,500 | 12,000 | 5,000 |
| 10,000 | 3,000 | 24,000 | 10,000 |

- Database search is unlikely to be the first limit: one 4-core machine handled 253 searches a second with 10,000 rides.
- Map and address calls are likely to be the first cost to grow. Compare them with the Geoapify plan before each step.
- Live location sends one update every 10 seconds per sharing driver. 100 drivers means about 10 writes a second, and each one is sent to that ride's passengers. Check the Supabase Realtime limits of your plan.
- Prices are left out because they change. Check the Supabase, Geoapify and tile provider pricing pages. Capacity for 10,000 members is not proven.

## Backups

Use Supabase daily backups, and point-in-time recovery if your plan has it. Test one restore on staging before launch. Identity documents are in Storage, which database backups do not include.
