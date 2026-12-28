# Member 2 Refund Integration Guide (Phase 9)

1. **Initiate Refund (Assigned Admin)**: `supabase.rpc('initiate_refund', { p_booking_id, p_reason })` → `refund_processing`.
2. **Submit/Update UPI (Customer)**: `supabase.rpc('submit_refund_upi', { p_booking_id, p_upi_id })` (pass `null` for original method).
3. **Lock Destination (Assigned Admin)**: `supabase.rpc('lock_refund_destination', { p_booking_id, p_expected_upi })`.
4. **Complete Refund (Assigned Admin)**: `supabase.rpc('complete_refund', { p_booking_id, p_amount, p_utr, p_refund_date, p_attach_proof })` → `refunded`.
5. **Upload/Download Proof**: `upload_refund_proof` (`FormData`: `refund_id`, `file`) and `get_signed_download_url({ refund_id })`.
