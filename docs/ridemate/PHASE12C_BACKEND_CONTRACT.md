# Phase 12C.2 — Backend Contract (15 RPCs)

## Ride Publishing & Management
- `create_ride(...)` -> `{ ride_id, status: 'DRAFT' }`
- `update_ride(p_ride_id, p_departure_at, p_seats_offered, p_waiting_time_minutes, p_notes)` -> `{ ride_id, updated: true }`
- `publish_ride(p_ride_id)` -> `{ ride_id, status: 'PUBLISHED' }`
- `cancel_ride(p_ride_id, p_reason)` -> `{ ride_id, status: 'CANCELLED' }`
- `get_ride_details(p_ride_id)` -> JSONB safe projection
- `get_my_rides()` -> `SETOF public.rides`
- `search_rides(p_pickup_lat, p_pickup_lon, p_dest_lat, p_dest_lon, p_radius_meters)` -> matching `PUBLISHED` & `PUBLIC` rides

## Passenger Requests & Geospatial Matching
- `create_passenger_ride_request(...)` -> `{ request_id, status: 'OPEN' }`
- `update_passenger_ride_request(p_request_id, p_required_seats, p_notes)` -> `{ request_id, updated: true }`
- `cancel_passenger_ride_request(p_request_id)` -> `{ request_id, status: 'CANCELLED' }`
- `get_my_passenger_ride_requests()` -> `SETOF public.ride_passenger_requests`
- `search_passenger_ride_requests(...)` -> `SETOF public.ride_passenger_requests`
- `get_matching_rides(...)` -> `ST_LineLocatePoint` same-direction + `ST_DWithin` route matching
- `get_matching_passenger_requests(p_ride_id)` -> compatible open passenger requests
- `expire_outdated_rides()` (`service_role` only) -> `{ expired_rides, expired_requests }`
