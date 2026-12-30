# Phase 12C.2 — Geospatial Matching Algorithm
- Uses PostGIS `ST_DWithin` on `geography(Point, 4326)` for metric radius filtering.
- Labels exact matches within 500m as `Exact Match` and wider radius matches as `Nearby Pickup`.
- Detour matches beyond straight-line proximity are marked `is_provisional = true` until server-side routing is integrated.
