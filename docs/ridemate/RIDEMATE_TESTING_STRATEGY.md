# YatraSetu RideMate — Testing Strategy

## 1. Database & Concurrency Tests (PGlite / pgTAP)
- Prevent self-join, double booking, and seat overbooking under concurrent `respond_to_join_request` calls.
- Verify RLS isolation for `ride_messages`, `ride_emergency_contacts`, `ride_vehicle_documents`, and `ride_incidents`.
- Verify `max_passenger_seats <= 1` constraint for two-wheelers.

## 2. Edge Function & Frontend Tests
- Deno unit tests for `upload_ridemate_document`, `get_ridemate_doc_signed_url`, and `trigger_ride_sos`.
- Vitest + React Testing Library for Offer a Ride, Find a Ride, Join Requests, and Verification Centre.
