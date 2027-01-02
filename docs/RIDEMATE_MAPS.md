# RideMate maps

Address search, reverse geocoding and road routes use Ola Maps through the
`ridemate_geo` Supabase Edge Function. Set `OLA_MAPS_API_KEY` as a Supabase
function secret. The browser never receives this key.

Simple maps (search, offer, booking) use OpenStreetMap tiles by default. The live trip has its own map, see the end of this page. The browser
loads tiles for the visible area and displays OpenStreetMap attribution. See the
[OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
Ola Maps attribution is shown for location services.

## Local configuration

Put `OLA_MAPS_API_KEY` in the ignored `supabase/functions/.env` file. Do not
commit it or prefix it with `VITE_`. Run local Supabase and serve
`ridemate_geo` with that env file.

## Production rollout

1. Apply the new database migration with the Supabase CLI. It versions the
   shared cache so Geoapify answers are not reused as Ola answers. Existing
   drafts may need their route recalculated.
2. Set the `OLA_MAPS_API_KEY` secret in the target Supabase project.
3. Deploy the `ridemate_geo` Edge Function to that project. Verify a new address
   search, reverse lookup and route on the website.

These steps change the live backend. Coordinate the migration and function
deployment together. No Netlify map key is needed for location services.

The database counters are internal request limits, not an estimate of Ola Maps
billing. Check the Ola Maps dashboard for actual usage and current plan limits.
The existing daily cap is 2,700 requests and the shared per-minute cap is 240.

## Map background

To change the tile provider independently, set these variables in Netlify and
rebuild the website.

| Variable | Example |
| --- | --- |
| `VITE_MAP_TILE_URL` | `https://tiles.example.com/{z}/{x}/{y}.png` |
| `VITE_MAP_TILE_CREDIT` | `© Example Maps © OpenStreetMap contributors` |

Tile URLs are public. Use a separately restricted browser key if the tile
provider requires one. Never put the server-side Ola Maps key in a tile URL.

## Options

Compare current prices and terms on each provider's own page before choosing. Nothing has been bought.

| Option | Good | To consider |
| --- | --- | --- |
| Our own tile file (Protomaps PMTiles) on file storage | No cost per map view, no key, India only is enough | Needs a small code change (vector tiles), storage and traffic cost, someone to update the file |
| A hosted tile plan (for example MapTiler or Stadia Maps) | Works by setting the two variables | Monthly limit or bill, needs a restricted browser key |
| Stay on OpenStreetMap | Free | Only for light use. It can be blocked without notice |

Recommendation: stay on OpenStreetMap for the test group. Choose a hosted plan with a hard spending limit before many members open the map every day.

## Steps to move

1. Choose the provider and look at its price on its own page. One look at a map loads about 15 to 40 tiles, and moving it loads more: 1,000 map views a day are roughly 1 million tiles a month.
2. Create a key for tiles only, allowed for `yaarido.in` only, with a hard spending limit.
3. Set the two variables in Netlify for a **deploy preview** first. Look at the map on a phone, in a village as well as a city, and check the credit line.
4. Set them for production and deploy.
5. To go back, delete the two variables and deploy again. The map then uses OpenStreetMap. Nothing else changes, because search and routes do not depend on the tiles.


# The live trip (map, tracking, new routes)

## What runs where

| Part | File | What it does |
| --- | --- | --- |
| Filter on the driver's phone | `src/utils/liveTrack.js` | Refuses invalid, old, inaccurate and impossible readings, smooths the rest, holds a standing vehicle still |
| Sharing | `src/services/liveSharing.js` | One store for the whole app: sends every 3 to 5 seconds while driving, every 15 while standing, keeps the places between while offline, asks for a new route |
| Database | `20270211090000_ride_live_tracking.sql` | `share_ride_position` (driver only, numbered, never an older one), `get_ride_track` (people of this ride only), live route, road driven. All of it is deleted when sharing stops or the ride ends |
| Routes | `supabase/functions/ridemate_geo`, operation `live_route` | Asks Ola Maps from the position the server already has to the stops that are left |
| Screens | `src/pages/ridemate/RideMateTripPage.jsx`, `src/components/ridemate/live/` | Map, sheet, next instruction, controls |

The position from the phone and the place on the road are separate. The marker moves onto the road only when distance, direction and progress agree. If the vehicle is beside the road, it is shown beside the road.

A new route is asked for when several readings in a row are further from the road than the accuracy explains, or go back along it. The next question waits at least 20 seconds, then longer, up to 5 minutes, and a ride can have at most 150. Until the new route is there, the page says that the line is the last one known and shows no arrival time.

## The background of the live map

MapLibre GL (free, BSD) draws the free vector map of [OpenFreeMap](https://openfreemap.org/): no key, no cookies, no limit on views, attribution shown on the map. It can turn with the vehicle and stays sharp at every zoom, which the OpenStreetMap pictures cannot. It comes without a service promise. If it does not load, or the phone has no WebGL, the page uses the simple Leaflet map with the same positions.

## Google Maps (built in, off until the owner sets a key)

`src/components/ridemate/live/GoogleLiveMap.jsx` shows the same trip on the Maps JavaScript API. Without `VITE_GOOGLE_MAPS_KEY` nothing of Google is loaded. When the key is refused, the daily limit is reached or Google does not answer, the page changes to the free map, and then to the simple one. Positions, filter, new routes and arrival times are ours on every map.

**Why not the Maps SDK for Android.** The Android app is a Trusted Web Activity: Chrome shows the website. There is no native screen in which the SDK could draw, and a WebView with this map inside would still be the JavaScript API. A native map needs a native app for the live trip (own screens, sign-in, live updates, a second code base). The JavaScript API is the right one for the website, the installed web app and the Android app of today.

**What it may be used for.** Only the picture of the map, the traffic layer and our own markers and lines. The road comes from Ola Maps, for both phones from the server. Google's own routes, places and travel times are not asked for: that costs more, and [Google's terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) do not allow them on another map, which our fallback would be.

**Price.** Each opening of a live trip is one *Dynamic Maps* load. Google's [price list for India](https://developers.google.com/maps/billing-and-pricing/pricing-india) gives a free number of loads each month (70,000 when this was written) and charges after that. A billing account with a card is needed even for the free part. Check the present numbers in the console before switching on. It is not "free without limit".

**Switching on** (the owner does steps 1 to 3, in their own Google Cloud account):

1. Create a project, connect billing, switch on **Maps JavaScript API** only.
2. Create a key. *Application restrictions*: websites, `https://yaarido.in/*` and `https://www.yaarido.in/*`. *API restrictions*: Maps JavaScript API only. Such a key is public by nature: the restrictions and limits protect it, not secrecy.
3. Limits, before anything else: in *Quotas* set map loads per day (for example 2,000, which stays below 70,000 a month) and per minute, and in *Billing > Budgets* an alert at ₹1 and at ₹500. A budget only sends a message. The daily quota is what stops the cost.
4. Optional: a map ID of the type *vector*. Only then can the map turn with the vehicle and tilt.
5. In Netlify set `VITE_GOOGLE_MAPS_KEY` (and `VITE_GOOGLE_MAPS_ID`).
6. In `netlify.toml` widen the security rule, which today refuses Google's script on purpose: `script-src` + `https://maps.googleapis.com`; `img-src` + `https://*.googleapis.com https://*.gstatic.com`; `connect-src` + `https://*.googleapis.com https://*.gstatic.com`; `font-src` + `https://fonts.gstatic.com`; `style-src` + `https://fonts.googleapis.com`; for a vector map `worker-src` + `blob:`. Change `src/test/headers.test.js` with it.
7. Name Google Maps in the privacy policy: the phone then talks to Google, which sees the address of the network and the part of the map that is opened.
8. Deploy a preview, open a live trip on a phone, then production. To go back, delete the variables.

Until steps 5 and 6 are both done the page uses the free map. This was tried in a browser: without a key Google draws its map with "For development purposes only", with a wrong key and with today's security rule the page changes to the free map by itself. With a real key it has not been tried yet.

## Cost

| Service | Price | One ride |
| --- | --- | --- |
| Map picture (OpenFreeMap) | free | 0 |
| Routes (Ola Maps) | [100,000 calls a month free](https://maps.olakrutrim.com/pricing), then ₹0.199 a call | 1 call, and 1 for each time the driver really leaves the road |
| Live updates (Supabase Realtime) | part of the plan, up to its message limit | about 4,800 messages for one hour with 3 passengers |

Our own limits stay: 2,700 map questions a day and 240 a minute for everybody together.

## What it cannot do

- **Background**: a browser, and the Android app that shows this website, stop reading the GPS when the phone is locked or another app is open. The page keeps the screen on, says so, and shows the gap afterwards. Only a native app with a foreground service could go on. That needs the Android background work, a Play Store declaration and a disclosure to the driver. Recommended only when real rides show that drivers need it.
- **Traffic** is not drawn. Arrival times are calculated from the length of the road that is left.
- **Voice** is not offered. The next turn is shown only when Ola Maps sends instructions with the route.
- **Flyovers and roads beside each other** closer than the GPS accuracy cannot be told apart until the vehicle moves away from one of them.
- Tests drive simulated journeys through the real code. They do not replace a drive with two phones: see the list for real devices.
