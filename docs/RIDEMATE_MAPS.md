# RideMate maps

Address search, reverse geocoding and road routes use Ola Maps through the
`ridemate_geo` Supabase Edge Function. Set `OLA_MAPS_API_KEY` as a Supabase
function secret. The browser never receives this key.

The map background continues to use OpenStreetMap tiles by default. The browser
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
2. Create a key for tiles only, allowed for `yatrasetu-travels.netlify.app` only, with a hard spending limit.
3. Set the two variables in Netlify for a **deploy preview** first. Look at the map on a phone, in a village as well as a city, and check the credit line.
4. Set them for production and deploy.
5. To go back, delete the two variables and deploy again. The map then uses OpenStreetMap. Nothing else changes, because search and routes do not depend on the tiles.
