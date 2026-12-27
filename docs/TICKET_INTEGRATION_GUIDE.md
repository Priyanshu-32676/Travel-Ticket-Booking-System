# Ticket Integration Guide (Member 2)

```javascript
// 1. Start booking processing (Admin)
await supabase.rpc('start_booking_processing', { p_booking_id: bookingId });

// 2. Upload confirmed ticket (Admin, max 20 MB: PDF/JPG/PNG/WEBP)
const form = new FormData();
form.append('booking_id', bookingId);
form.append('ticket_number', ticketNumber);
form.append('file', ticketFile);
await supabase.functions.invoke('upload_confirmed_ticket', { body: form });

// 3. Confirm booking (Admin)
await supabase.rpc('confirm_booking', { p_booking_id: bookingId });

// 4. Download confirmed ticket (Customer when confirmed, or Assigned Admin)
const { data } = await supabase.functions.invoke('get_signed_download_url', {
  body: { ticket_id: ticketId },
});
```
