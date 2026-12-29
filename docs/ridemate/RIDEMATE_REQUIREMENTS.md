# YatraSetu RideMate — Requirements (Proposed)

## 1. User Eligibility
- Single Supabase Auth account for both offering and joining rides.
- **Mandatory**: Verified email, verified mobile number, adult eligibility (18+), and identity verification.
- **Vehicle Owners**: Valid driving licence for the category, verified RC, valid insurance, and admin approval.
- **College Verification**: Optional for `PUBLIC` and `PRIVATE` rides; required only for `COLLEGE_ONLY` rides.

## 2. Dynamic Seat Availability
- `registered_seating_capacity` (includes driver)
- `already_travelling_count` (includes driver + off-platform companions)
- `seats_offered` (owner-selected, `1 <= seats_offered <= registered_seating_capacity - already_travelling_count`)
- `reserved_seats` (active platform reservations)
- `remaining_seats = seats_offered - reserved_seats`
- Two-wheelers: `registered_seating_capacity = 2`, max 1 passenger. Four-wheelers: multiple passengers within verified capacity.
