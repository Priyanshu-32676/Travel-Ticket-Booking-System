# YatraSetu RideMate — Project Overview (Proposed)

## 1. Vision
YatraSetu RideMate is a peer-to-peer ride-sharing platform integrated into **YatraSetu Travels** (`https://yatrasetu-travels.netlify.app`), connecting verified travellers (students, working professionals, and the general public) heading in the same direction.

## 2. System Architecture
```mermaid
flowchart LR
  U["Verified User (Owner / Passenger)"] --> FE["React + Vite Frontend (Netlify)"]
  FE --> AUTH["Supabase Auth (Existing)"]
  FE --> RPC["PostgreSQL RPCs (Proposed)"]
  FE --> EF["Edge Functions (Proposed)"]
  RPC --> DB["RideMate Tables (Isolated from Ticket Bookings)"]
  EF --> ST["Private Storage (ridemate-docs)"]
```

## 3. Core Principles
- **Free Matching MVP**: Zero fares, zero commissions, and zero commercial dispatch until legal/insurance clearance.
- **Public + College + Private Visibility**: Supports `PUBLIC`, `COLLEGE_ONLY` (multi-college), and `PRIVATE` (invite-only) rides.
- **Two-Wheelers & Four-Wheelers**: Supports motorcycles/scooters (max 1 passenger, helmet mandatory) and cars (dynamic seat capacity, seatbelts mandatory).
