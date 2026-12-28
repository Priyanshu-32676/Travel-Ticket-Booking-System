# Refund Integration Guide (Phase 9 — Issue #26)

1. `await supabase.rpc('initiate_refund', { p_booking_id, p_reason })` *(Assigned Admin)*
2. `await supabase.rpc('submit_refund_upi', { p_booking_id, p_upi_id })` *(Customer Owner)*
3. `await supabase.rpc('lock_refund_destination', { p_booking_id, p_expected_upi })` *(Assigned Admin)*
4. `await supabase.rpc('complete_refund', { p_booking_id, p_amount, p_utr, p_refund_date, p_attach_proof })` *(Assigned Admin)*
