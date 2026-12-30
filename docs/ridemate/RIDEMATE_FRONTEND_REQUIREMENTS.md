# YatraSetu RideMate — Frontend Requirements (Member 2: AshuKumar412)

> [!NOTE]
> All routes, components, and services below are **proposed** and not yet implemented.

## 1. Service & RideMate Navigation
Top-level service bar: `Train | Flight | Bus | RideMate`

RideMate Navigation:
- RideMate Home, Find a Ride, Offer a Ride, Request a Ride, My Rides, Join Requests, My Vehicles, Verification Centre, Ride Partners, Messages, Safety Centre, Ratings and Reviews.

## 2. Key UI Requirements
- Mobile-first responsive design preserving YatraSetu Travels Tailwind CSS tokens.
- Support both two-wheeler and four-wheeler ride cards.
- Dynamic seat selection (`already_travelling_count` -> auto-calculated max offer -> `seats_offered` -> real-time `remaining_seats`).
- `PUBLIC`, `COLLEGE_ONLY`, and `PRIVATE` visibility filters.
