# Ticket Integration Guide (Member 2)

```javascript
// 1. Start booking processing (Admin)
await supabase.rpc('start_booking_processing', { p_booking_id: bookingId });

// 2. Upload confirmed ticket (Admin, max 20 MB: PDF/JPG/PNG/WEBP)
const form = new FormData();
form.append('booking_id', bookingId);
form.append('ticket_number', ticketNumber);
form.append('actual_ticket_cost', actualTicketCost); // required, >= 0
form.append('file', ticketFile);
await supabase.functions.invoke('upload_confirmed_ticket', { body: form });

// 2b. Replace confirmed ticket (Admin)
const replaceForm = new FormData();
replaceForm.append('ticket_id', ticketId);
replaceForm.append('ticket_number', newTicketNumber);
replaceForm.append('actual_ticket_cost', newCost);
replaceForm.append('reason', reason);
replaceForm.append('file', newFile);
await supabase.functions.invoke('replace_confirmed_ticket', { body: replaceForm });

// 3. Confirm booking (Admin)
await supabase.rpc('confirm_booking', { p_booking_id: bookingId });

// 4. Download confirmed ticket (Customer when confirmed, or Assigned Admin)
const { data } = await supabase.functions.invoke('get_signed_download_url', {
  body: { ticket_id: ticketId },
});
```
