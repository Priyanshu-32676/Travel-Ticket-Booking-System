# Phase 12B.1 — Integration Guide

## RPCs
- `register_ride_member(p_display_name, p_terms_version, p_accept_terms, p_accept_privacy)`
- `register_ride_vehicle(p_vehicle_type, p_manufacturer, p_model, p_registration_number, p_vehicle_colour, p_fuel_type, p_registered_seating_capacity)`
- `review_ride_document(p_document_id, p_decision, p_rejection_reason)` (admin only)
- `suspend_ride_member(p_user_id, p_reason)` (admin only)
- `reinstate_ride_member(p_user_id, p_reason)` (admin only)

## Edge Functions
- `POST /functions/v1/upload_ridemate_document` (`multipart/form-data`: `doc_category`, `file`, optional `vehicle_id`, `expires_at`)
- `POST /functions/v1/get_ridemate_doc_signed_url` (`{ document_id }` -> `{ signed_url, expires_in: 60 }`)
