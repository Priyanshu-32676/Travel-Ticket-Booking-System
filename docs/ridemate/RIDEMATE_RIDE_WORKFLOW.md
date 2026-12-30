# YatraSetu RideMate — Ride Lifecycle Workflow

```mermaid
stateDiagram-v2
  [*] --> published: publish_ride()
  published --> seat_reserved: respond_to_join_request(accept)
  published --> cancelled: cancel_ride()
  seat_reserved --> pickup_verified: verify_pickup_otp()
  seat_reserved --> cancelled: cancel_ride() / leave_ride()
  pickup_verified --> in_progress: start_ride()
  in_progress --> completed: complete_ride()
  completed --> safe_arrival_confirmed: confirm_safe_arrival()
  safe_arrival_confirmed --> [*]
```
