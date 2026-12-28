# Booking Feedback Guide (Issue #18)

```javascript
// 1. Submit feedback
const { data, error } = await supabase.rpc('submit_booking_feedback', {
  p_booking_id: bookingId,
  p_rating: 5,
  p_comment: 'Smooth booking experience!',
  p_skipped: false,
});

// 2. Skip feedback (final response)
await supabase.rpc('submit_booking_feedback', {
  p_booking_id: bookingId,
  p_rating: null,
  p_comment: null,
  p_skipped: true,
});

// 3. Fetch customer's own feedback / Admin fetches all feedback
const { data: feedback } = await supabase
  .from('booking_feedback')
  .select('*')
  .eq('booking_id', bookingId)
  .maybeSingle();
```
