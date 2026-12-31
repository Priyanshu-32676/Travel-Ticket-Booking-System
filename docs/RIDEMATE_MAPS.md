# RideMate maps

## What is used today

| Part | Service | How it is protected |
| --- | --- | --- |
| Address search, "use my location", routes | Geoapify, only through the Supabase function `ridemate_geo` | Key is a Supabase secret. Allowed website addresses, a limit per person, a cache and a daily credit limit apply. The browser never calls Geoapify. |
| Map picture (tiles) | `tile.openstreetmap.org` | No key. The OpenStreetMap community pays for this server and its [usage policy](https://operations.osmfoundation.org/policies/tiles/) allows light, normal use only. |

The map keeps to that policy: it loads tiles only for the part of the map a person looks at, never in advance, lets the browser cache them, and shows the credit "© OpenStreetMap contributors". The offline copy of the website does not store tiles.

If tiles cannot load, the map says so. The route line, markers, distance and time still work, because they do not come from the tile server.

## When to change the tile provider

Change it before any of these is true:

- public rides open in a whole state, or more than a few hundred people open a map each day;
- the map often shows "The map picture could not load";
- OpenStreetMap asks us to.

## How to change it

No code change is needed. Set these in Netlify, then deploy again:

| Variable | Example |
| --- | --- |
| `VITE_MAP_TILE_URL` | `https://tiles.example.com/{z}/{x}/{y}.png` |
| `VITE_MAP_TILE_CREDIT` | `© Example Maps © OpenStreetMap contributors` (this text replaces the credit on the map, so name everyone the provider asks for) |

A tile address is public, because every browser loads it. If the provider needs a key in the address, use a **separate** key that works for tiles only and is limited to `yatrasetu-travels.netlify.app`. Never use the `yatrasetu-server` Geoapify key here.

## Options

Compare current prices and terms on each provider's own page before choosing. Nothing has been bought.

| Option | Good | To consider |
| --- | --- | --- |
| Our own tile file (Protomaps PMTiles) on file storage | No cost per map view, no key, India only is enough | Needs a small code change (vector tiles), storage and traffic cost, someone to update the file |
| A hosted tile plan (for example MapTiler, Stadia Maps or Geoapify) | Works by setting the two variables | Monthly limit or bill, needs a restricted browser key |
| Stay on OpenStreetMap | Free | Only for light use. It can be blocked without notice |

Recommendation: stay on OpenStreetMap while rides are closed. Choose a hosted plan with a hard spending limit before the first state opens.
