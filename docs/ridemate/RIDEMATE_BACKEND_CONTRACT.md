# YatraSetu RideMate — Backend API Contract

## 1. Proposed RPCs (18 `SECURITY DEFINER` Functions)
1. `register_ride_member()` -> initializes `ride_members` for `auth.uid()`
2. `submit_college_verification(p_college_id, p_student_id, p_doc_path)`
3. `register_ride_vehicle(p_vehicle_type, p_make_model, p_reg_number)`
4. `review_ride_verification(p_target_type, p_target_id, p_decision, p_reason)` (admin only)
5. `publish_ride(p_vehicle_id, p_pickup_id, p_dest_id, p_departure_at, p_flex_minutes, p_helmet_available, p_college_only, p_instructions)`
6. `search_matching_rides(p_pickup_id, p_dest_id, p_date, p_vehicle_type)`
7. `create_passenger_ride_request(p_pickup_id, p_dest_id, p_departure_at, p_flex_minutes, p_helmet_needed)`
8. `request_to_join_ride(p_ride_id, p_message)`
9. `respond_to_join_request(p_request_id, p_decision)` (atomic seat reservation with `FOR UPDATE`)
10. `cancel_ride(p_ride_id, p_reason)`
11. `leave_ride(p_ride_id, p_reason)`
12. `verify_pickup_otp(p_ride_id, p_otp)`
13. `start_ride(p_ride_id)`
14. `complete_ride(p_ride_id)`
15. `confirm_safe_arrival(p_ride_id)`
16. `submit_ride_review(p_ride_id, p_reviewee_id, p_rating, p_comment)`
17. `report_ride_incident(p_ride_id, p_reported_user_id, p_category, p_description)`
18. `block_ride_member(p_blocked_id)`

## 2. Proposed Edge Functions (3 Functions)
1. `upload_ridemate_document`: Validates JPEG/PNG/WEBP/PDF, uploads to private `ridemate-docs` bucket, and records metadata.
2. `get_ridemate_doc_signed_url`: Issues 60-second signed URLs for owner or verified admin only.
3. `trigger_ride_sos`: Records SOS incident and notifies emergency contact / admin.
