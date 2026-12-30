# YatraSetu RideMate — Database Schema (Proposed — Not Yet Implemented)

## 1. Entity-Relationship Diagram
```mermaid
erDiagram
  ride_colleges ||--o{ ride_college_verifications : verifies
  ride_members ||--o{ ride_college_verifications : submits
  ride_members ||--o{ ride_vehicles : owns
  ride_vehicles ||--o{ ride_vehicle_documents : has
  ride_locations ||--o{ rides : pickup_or_drop
  ride_members ||--o{ rides : offers
  rides ||--o{ ride_join_requests : receives
  rides ||--o{ ride_participants : reserves
  rides ||--o{ ride_invitations : invites
  rides ||--o{ ride_messages : chats
  rides ||--o{ ride_reviews : rates
  rides ||--o{ ride_incidents : reports
```

## 2. Proposed Tables (21 Normalized Tables)
1. `ride_colleges` (`id`, `name`, `domain`, `city`, `is_active`, `created_at`)
2. `ride_members` (`user_id` PK -> `profiles.id`, `is_adult_verified`, `identity_verified`, `college_verified`, `rider_verified`, `status`, `rating_avg`, `completed_rides_count`, `created_at`)
3. `ride_college_verifications` (`id`, `user_id`, `college_id`, `student_id_number`, `doc_path`, `status`, `reviewed_by`, `reviewed_at`, `rejection_reason`, `expires_at`, `created_at`)
4. `ride_vehicles` (`id`, `owner_id`, `vehicle_category` [`motorcycle`,`scooter`,`electric_motorcycle`,`electric_scooter`,`hatchback`,`sedan`,`suv`,`muv`,`electric_car`,`other_passenger_car`], `manufacturer`, `model`, `registration_number` UNIQUE, `colour`, `fuel_type`, `registered_seating_capacity`, `rc_status`, `insurance_status`, `approval_status`, `created_at`)
5. `ride_vehicle_documents` (`id`, `vehicle_id`, `doc_type` [`dl`,`rc`,`insurance`,`photo`], `doc_path`, `expires_at`, `status`, `reviewed_by`, `reviewed_at`, `rejection_reason`, `created_at`)
6. `ride_locations` (`id`, `name`, `city`, `landmark`, `is_active`, `created_at`)
7. `rides` (`id`, `rider_id`, `vehicle_id`, `pickup_location_id`, `destination_location_id`, `departure_at`, `flex_minutes`, `already_travelling_count`, `seats_offered`, `reserved_seats`, `visibility` [`PUBLIC`,`COLLEGE_ONLY`,`PRIVATE`], `helmet_available`, `luggage_allowance`, `meeting_point`, `instructions`, `status`, `created_at`)
8. `ride_invitations` (`id`, `ride_id`, `invited_user_id`, `token_hash`, `expires_at`, `revoked_at`, `created_at`)
9. `ride_passenger_requests` (`id`, `passenger_id`, `pickup_location_id`, `destination_location_id`, `desired_departure_at`, `flex_minutes`, `required_seats`, `vehicle_preference`, `luggage_needed`, `visibility`, `status`, `created_at`)
10. `ride_match_offers` (`id`, `passenger_request_id`, `ride_id`, `rider_id`, `status`, `created_at`)
11. `ride_join_requests` (`id`, `ride_id`, `passenger_id`, `seats_requested`, `status`, `message`, `created_at`, UNIQUE(`ride_id`, `passenger_id`))
12. `ride_participants` (`id`, `ride_id`, `user_id`, `role`, `seats_reserved`, `status`, `safe_arrival_confirmed_at`, `joined_at`, UNIQUE(`ride_id`, `user_id`))
13. `ride_status_history` (`id`, `ride_id`, `old_status`, `new_status`, `changed_by`, `reason`, `created_at`)
14. `ride_pickup_otps` (`id`, `ride_id`, `participant_id`, `otp_hash`, `expires_at`, `verified_at`, `attempts`)
15. `ride_messages` (`id`, `ride_id`, `sender_id`, `body`, `created_at`)
16. `ride_reviews` (`id`, `ride_id`, `reviewer_id`, `reviewee_id`, `rating`, `comment`, `created_at`, UNIQUE(`ride_id`, `reviewer_id`, `reviewee_id`))
17. `ride_blocks` (`blocker_id`, `blocked_id`, `created_at`, PRIMARY KEY(`blocker_id`, `blocked_id`))
18. `ride_incidents` (`id`, `ride_id`, `reporter_id`, `reported_user_id`, `category`, `description`, `status`, `resolved_by`, `created_at`)
19. `ride_emergency_contacts` (`id`, `user_id`, `contact_name`, `contact_phone`, `relationship`, `created_at`)
20. `ride_notifications` (`id`, `user_id`, `ride_id`, `title`, `body`, `is_read`, `created_at`)
21. `ride_verification_audit` (`id`, `actor_id`, `target_user_id`, `action`, `metadata`, `created_at`)
