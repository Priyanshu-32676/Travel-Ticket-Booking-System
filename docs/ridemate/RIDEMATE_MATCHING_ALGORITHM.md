# YatraSetu RideMate — Matching Algorithm

## 1. Pilot Matching Criteria (No Paid Maps API)
1. **Exact Location Match**: `pickup_location_id` and `destination_location_id` match approved pilot locations.
2. **Time Window Overlap**: `|ride.departure_at - desired_departure_at| <= (ride.flex_minutes + req.flex_minutes)`.
3. **Capacity & Safety**: `seats_available >= 1`, `helmet_available = true` (if `helmet_needed = true`).
4. **Community & Blocklist Filter**: Exclude rides where `blocker_id`/`blocked_id` exists in `ride_blocks`; enforce `college_only` if set.
5. **Ranking**: Sort by smallest time delta, then highest `rating_avg`, then `completed_rides_count`.
