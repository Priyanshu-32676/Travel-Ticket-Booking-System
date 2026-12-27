# Booking & Quotation Integration Guide (Member 2)

## 1. Overview
All booking and quotation mutations are executed via `supabase.rpc(...)` using the authenticated user's session.

## 2. JavaScript Integration Examples

```javascript
import { supabase } from './supabaseClient';

// 1. Create Booking (Customer)
export async function createBooking(form) {
  const { data, error } = await supabase.rpc('create_booking', {
    p_travel_type: form.travelType,
    p_source: form.source,
    p_destination: form.destination,
    p_journey_date: form.journeyDate,
    p_return_date: form.returnDate || null,
    p_special_requirements: form.specialRequirements || null,
    p_passengers: form.passengers,
  });
  if (error) throw error;
  return data; // { booking_id, booking_reference, status: 'request_submitted' }
}

// 2. Claim Booking for Review (Admin)
export async function startBookingReview(bookingId) {
  const { data, error } = await supabase.rpc('start_booking_review', { p_booking_id: bookingId });
  if (error) throw error;
  return data;
}

// 3. Create / Update / Send Quotation (Admin)
export async function createQuotation(bookingId, amount, serviceCharge, notes, validUntil) {
  const { data, error } = await supabase.rpc('create_quotation', {
    p_booking_id: bookingId,
    p_amount: amount,
    p_service_charge: serviceCharge,
    p_notes: notes,
    p_valid_until: validUntil,
  });
  if (error) throw error;
  return data;
}

export async function sendQuotation(quotationId) {
  const { data, error } = await supabase.rpc('send_quotation', { p_quotation_id: quotationId });
  if (error) throw error;
  return data;
}

// 4. Accept / Reject Quotation (Customer)
export async function acceptQuotation(quotationId) {
  const { data, error } = await supabase.rpc('accept_quotation', { p_quotation_id: quotationId });
  if (error) throw error;
  return data; // { booking_id, quotation_id, status: 'payment_pending', accepted_at }
}

export async function rejectQuotation(quotationId, remarks) {
  const { data, error } = await supabase.rpc('reject_quotation', {
    p_quotation_id: quotationId,
    p_remarks: remarks,
  });
  if (error) throw error;
  return data;
}

// 5. Cancel Booking (Customer or Assigned Admin, before payment submission)
export async function cancelBooking(bookingId, remarks) {
  const { data, error } = await supabase.rpc('cancel_booking', {
    p_booking_id: bookingId,
    p_remarks: remarks,
  });
  if (error) throw error;
  return data;
}
```
