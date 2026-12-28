# Issue #3 Frontend Integration Guide (Phase 6A)

## 1. Revised `create_booking` RPC
```javascript
const { data, error } = await supabase.rpc('create_booking', {
  p_travel_type: 'Train', // 'Flight' | 'Train' | 'Bus'
  p_source: 'NDLS',
  p_destination: 'BCT',
  p_journey_date: '2027-01-15',
  p_return_date: null,
  p_special_requirements: null,
  p_passengers: [{ full_name: 'A', age: 25, gender: 'male', passenger_type: 'adult' }],
  p_booking_type: 'tatkal', // 'normal' | 'tatkal' | null
  p_train_number_or_name: '12952',
  p_train_class: '3A',
  p_boarding_station: 'NDLS',
});
```

## 2. Revised Ticket Workflow
1. `confirm_booking({ p_booking_id })` transitions `booking_in_progress` → `confirmed` (no ticket required yet).
2. `upload_confirmed_ticket` Edge Function requires `bookings.status === 'confirmed'` and notifies the customer.
3. `get_signed_download_url`:
   - `{ receipt_id: "UUID" }` (Phase 5 deployed)
   - `{ ticket_id: "UUID" }` (Phase 6A)
   - `{ agency_asset: "logo" | "payment_qr" }` (Phase 6A)
