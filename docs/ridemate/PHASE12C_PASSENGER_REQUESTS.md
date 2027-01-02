# Phase 12C.4 — Passenger Ride Requests

- **Route**: `/customer/ridemate/request` (`RideMateRequestPage.jsx`)
- **Features**:
  - 4-step wizard (01 Journey, 02 Schedule, 03 Preferences, 04 Review & Submit) with two-column desktop layout and sticky route map.
  - `Asia/Kolkata` departure window validation, multi-seat two-wheeler restriction, college-only verification guard, and user-scoped `sessionStorage` draft persistence.
  - Integrated with `create_passenger_ride_request`, `update_passenger_ride_request`, `cancel_passenger_ride_request`, and `get_my_passenger_ride_requests`.
