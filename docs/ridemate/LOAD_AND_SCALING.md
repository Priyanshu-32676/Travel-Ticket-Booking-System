# RideMate: load test, limits and growth

Measured on 31 December 2026 with `supabase/tests/private/load.mjs` and [k6](https://k6.io) (open source), against the private copy of the backend. **Nothing was sent to the live website, Geoapify, Brevo or Razorpay.**

## What was tested

- 5,000 members, 500 drivers, 26,000 rides (6,000 still to come), 30,000 bookings, 60,000 messages and 150,000 notices.
- Members ask what the pages ask: counts, search, bookings, notices, conversations, ride details, rides nearby, popular routes, and book a seat. Each waits 2 to 8 seconds between two questions. One question in five is a search over a whole day, the heaviest one.
- One computer with 4 processors and 16 GB ran everything: the database, the API, the sign-in check and the load tool itself.

These numbers show slow queries and where it stops first. **They are not a promise for the live server**, which has other hardware, a network in between, and a shared processor.

## Result

| Members at once | Answers a second | Average | p95 | p99 | Server errors | Processor used by the database |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 1.4 | 25 ms | 134 ms | 173 ms | 0 % | 5 % |
| 50 | 6.9 | 22 ms | 87 ms | 164 ms | 0 % | 40 % |
| 100 | 14.3 | 23 ms | 104 ms | 226 ms | 0 % | 61 % |
| 250 | 33.5 | 26 ms | 128 ms | 184 ms | 0 % | 184 % |
| 500 | 68.1 | 57 ms | 244 ms | 495 ms | 0 % | 305 % |
| 1,000 | 82.6 | 2,967 ms | 9.7 s | 10 s | 4.5 % | 336 % (full) |
| 2,000 (earlier run) | 110 | 6,081 ms | 10 s | 10 s | 32 % | full |

100 % is one processor. The database used at most 21 connections, 10 of them busy, and about 870 MB of memory. Beyond 500 members the processor is full; questions then wait for a connection for 10 seconds and are refused with "Timed out acquiring connection from connection pool". Nothing was booked twice and nothing broke: it recovered by itself.

With only two processors for the database: 250 members p95 393 ms and no errors; 500 members p95 6.9 s and 0.6 % errors.

### Before and after

The same test before `20270120090000_ridemate_speed.sql`:

| Members at once | p95 before | Errors before | p95 now | Errors now |
| --- | --- | --- | --- | --- |
| 10 | 3.3 s | 0 % | 134 ms | 0 % |
| 50 | 3.5 s | 0 % | 87 ms | 0 % |
| 100 | 9.9 s | 2.2 % | 104 ms | 0 % |
| 250 | 10.2 s | 48.6 % | 128 ms | 0 % |

| One question, nobody else waiting | Before | Now |
| --- | --- | --- |
| Search between two near places | 3,785 ms | 212 ms |
| Other searches | 637 to 1,153 ms | 43 to 69 ms |
| Rides near me | 540 ms | 24 ms |
| Counts in the header | 97 ms | 2 ms |
| My bookings | 172 ms | 7 ms |
| Conversations | 161 ms | 6 ms |

112 answers of 8 members were compared before and after: every one is identical.

What was wrong: the notices of a member had no index; bookings were found by reading the whole table; search measured the road of every ride of the past; and small checks (may this person drive?) were planned again by Postgres at every call, about 3 ms for each ride.

## Limits of what we use today

Supabase organisation: **Free plan** (checked on 31 December 2026).

| Part | Today | What happens at the limit |
| --- | --- | --- |
| Database | Nano: shared processor, up to 0.5 GB memory, 60 connections, 500 MB recommended size. Used: 33 MB | Slow answers, then refused questions |
| Live updates (chat, position) | 200 open connections, 100 messages a second | New pages do not get live updates. Chat and bookings then ask every 15 seconds instead |
| Backups | **None automatic.** See `RECOVERY.md` | |
| Geoapify | 3,000 credits a day; our own limits stop before that | Address search pauses, typed answers from the store still work |
| Brevo | 300 e-mails a day, shared with train, bus and flight tickets | RideMate's optional e-mails stop at their own lower limit, so ticket e-mails are not affected |
| Map picture | openstreetmap.org, light use only | May be blocked without notice. See `docs/RIDEMATE_MAPS.md` |

One traveller with an open booking page uses one live connection. So **about 200 people with a live trip or chat open at the same time** is the hard limit today, whatever the database can do.

Measured on the private copy (`supabase/tests/private/realtime_load.mjs`, each member listens as the booking page does, everybody gets one chat message):

| Members listening | Connected | Got the message | Half within | 95 % within |
| --- | --- | --- | --- | --- |
| 50 | 50 | 50 | 0.6 s | 0.6 s |
| 100 | 100 | 100 | 0.4 s | 0.7 s |
| 200 | 200 | 200 | 0.5 s | 0.9 s |
| 250 | 200 | 200 | 0.7 s | 1.0 s |

The 201st listener is refused. The page then shows "Reconnecting" and asks every 15 seconds instead, so chat and position still work, only later. No message arrived twice.

Limits of requests: Supabase has no limit per member for the database address itself. RideMate has its own limits in the database for messages, bookings, start codes, complaints, uploads, accepted rules and announcements.

## 10,000 visitors at once

**Not supported today, and not shown by any test.** What the numbers say:

- Visitors who only read pages are served by Netlify's network, not by our database. They cost traffic, not database time.
- Members with RideMate open and doing nothing ask one small question a minute: 10,000 of them make about 170 questions a second of about 5 ms each.
- Members who search and book are the heavy part. At about 25 answers a second for each processor with quick answers, 10,000 busy members (about 2,000 questions a second) would need roughly 80 processors with today's queries. That is an estimate by simple multiplication, not a measurement.

### Steps, each only when needed

Prices from Supabase's documentation and from web searches on 31 December 2026, in US dollars a month, without tax. Check them before buying. **Nothing has been bought.**

| Step | When | What | About |
| --- | --- | --- | --- |
| 1 | Before real members pay for rides | Supabase Pro with Micro or Small: daily backups, no pause after inactivity, 500 live connections | $25 to $30 |
| 2 | More than about 100 busy members at once | Compute Large: 2 processors of our own, 8 GB. Our test with two processors handled 250 busy members | $125 |
| 3 | More than about 200 | Compute XL: 4 processors. Our test with four handled 500 | $225 |
| 4 | More than about 500 | 2XL (8 processors), results of popular searches kept for a minute, a read copy of the database, Supabase spend cap off for more than 500 live connections | $425 and more, plus use |
| Map | Before the first busy week | A paid tile plan or our own tile file | $0 to $60 |
| E-mail | More than 300 a day | Brevo Starter, 5,000 e-mails a month and up | from $9 |
| Website | When the free credits of Netlify run out | Netlify Personal or Pro | $9 to $20 |
| Recovery to any second | When a lost day of bookings is not acceptable | Point-in-time recovery, 7 days | $100 |

A load test on a separate, paid test project of the same size is needed before promising any number of members.

## What still limits growth

1. Search is the heaviest question: 40 to 210 ms of processor time each. It is asked only when somebody presses Search, not while typing.
2. Live updates use Postgres Changes. Supabase checks the access rules for every listener and every change, so this grows badly with thousands of listeners. The next step would be Realtime Broadcast, a change of code.
3. "Popular routes" reads all rides of the last 90 days: 50 ms with 26,000 rides. Keep the result for some minutes when there are many more.
4. One database in one region. No second copy.

## Run it again

Start the private backend as described in `supabase/tests/private/browser_journey.mjs`, have Docker running, then:

```bash
node supabase/tests/private/load.mjs 15 10,50,100,250,500,1000
```

The script refuses every address that is not this computer.
