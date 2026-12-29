# Phase 12C.3 — Offer a Ride Frontend
- Route: `/customer/ridemate/offer` (`RideMateOfferPage.jsx`)
- 5-step wizard: `01 Route` (`RideLocationSelector` + `RideRouteMap`), `02 Schedule` (IST), `03 Vehicle & Seats` (dynamic `getMyRideVehicles` + `computeMaxOfferableSeats`), `04 Preferences` (`PUBLIC`, `COLLEGE_ONLY`, `PRIVATE` disabled), `05 Review` (`Save as Draft` / `Publish Ride`).
- Service: `src/services/rideService.js` (`createRide`, `updateRide`, `publishRide`, `getRideDetails`, `getMyRides`, `cancelRide`).
