# Revenue Report Guide (IMPLEMENTED — NOT YET DEPLOYED)

```javascript
const { data, error } = await supabase.rpc('get_admin_revenue_report', {
  p_start_date: '2027-01-01',
  p_end_date: '2027-01-31',
  p_admin_id: null,
  p_travel_type: null,
  p_limit: 50,
  p_offset: 0,
});
// Returns array of { booking_reference, travel_type, passenger_count, journey_date,
//   total_paid, currency, ticket_number, actual_ticket_cost, agency_earning,
//   collector_admin_id, collector_admin_name }
```
