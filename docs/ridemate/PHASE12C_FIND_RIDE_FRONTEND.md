# Phase 12C.4 — Find a Ride Frontend

- **Route**: `/customer/ridemate/find` (`RideMateFindPage.jsx`)
- **Features**:
  - Top journey search panel with Geoapify location autocomplete, current location, choose on map, swap, date, preferred time, and required seats.
  - Left filter sidebar (desktop) and filter bottom sheet (mobile) for vehicle type, departure window, route match type, max walking distance, luggage allowance, college-only, and helmet availability.
  - List View and Map View toggle with Leaflet route preview.
  - Empty state ("No matching rides found yet.") with `Request a Ride` navigation preserving search criteria.
