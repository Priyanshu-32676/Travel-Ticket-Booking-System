# YatraSetu RideMate — Ready-to-Copy GitHub Issues

## Issue 1: [Phase 12B] RideMate Membership, Identity, Optional College & Vehicle Verification (Backend)
- **Assignee**: `Priyanshu-32676` | **Priority**: High | **Dependencies**: Phase 12A
- **Acceptance Criteria**: Verification tables, `ridemate-docs` private bucket, 2-wheeler & 4-wheeler registration, RPCs, Edge Functions, PGlite + Deno tests.

## Issue 2: [Phase 12B] RideMate Verification Centre & My Vehicles (Frontend)
- **Assignee**: `AshuKumar412` | **Priority**: High | **Dependencies**: Issue 1
- **Acceptance Criteria**: Mobile-first Verification Centre, document upload, status badges, Admin verification queue.

## Issue 3: [Phase 12C–12D] Ride Offers, Dynamic Seat Capacity, Search & Atomic Reservations (Backend)
- **Assignee**: `Priyanshu-32676` | **Priority**: High | **Dependencies**: Issue 1
- **Acceptance Criteria**: `rides` (`PUBLIC`/`COLLEGE_ONLY`/`PRIVATE`), `ride_locations`, `ride_join_requests`, `ride_participants`, `FOR UPDATE` concurrency tests.

## Issue 4: [Phase 12C–12D] Find a Ride, Offer a Ride (Dynamic Seats) & Join Requests UI (Frontend)
- **Assignee**: `AshuKumar412` | **Priority**: High | **Dependencies**: Issue 3
- **Acceptance Criteria**: Search filters, 2-wheeler & 4-wheeler ride cards, dynamic seat selector, Join Request management.

## Issue 5: [Phase 12E–12F] Pickup OTP, Ride Lifecycle, Chat & Safety Centre (Backend + Frontend)
- **Assignee**: `Priyanshu-32676` & `AshuKumar412` | **Priority**: High | **Dependencies**: Issue 3, Issue 4
- **Acceptance Criteria**: Individual pickup OTPs, start/complete/safe-arrival, restricted chat, SOS, incident reporting, block user.
