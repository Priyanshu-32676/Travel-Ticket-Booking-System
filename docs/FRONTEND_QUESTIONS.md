# Open Questions for Member 1 (Supabase Backend)

Based on `docs/DATABASE_SCHEMA.md`, `docs/BACKEND_CONTRACT.md`, `docs/SECURITY_RULES.md`, and `docs/AUTH_SETUP.md` on `origin/feature/supabase-backend`, please confirm the following items:

1. **Deployment Status**: Are the tables, RPCs, Edge Functions, and storage buckets currently deployed to the Supabase project (`fzrmbcinmqgiwwjirnax`)?
2. **Payment Receipt Upload Path & Policy**: What are the exact object path format (e.g., `<customer_id>/<booking_id>/<filename>`) and storage `INSERT` RLS policy for the `payment-receipts` bucket?
3. **Payment Edge Function Name**: `BACKEND_CONTRACT.md` specifies `submit_payment`, while `SECURITY_RULES.md` (Section 4.1) mentions `submit_payment_with_receipt`. Which Edge Function name is deployed?
4. **Public Agency Contact Details**: `SECURITY_RULES.md` currently sets `agency_settings` `anon` access to `None`. Should `anon` have `SELECT` access to public agency contact fields (phone, email, address) for the Contact page, or is a public view/RPC planned?
5. **Mobile Number + Password Login**: How will mobile number + password login work alongside email-confirmed signup (since `AUTH_SETUP.md` configures the Email provider and stores `phone` in `profiles` / metadata)?
6. **Train Fields in `bookings` and `create_booking`**: Please add the train-specific fields (`booking_type` Normal/Tatkal, train number/name, class, boarding station, berth preference) and configurable Tatkal settings to `bookings`, `agency_settings`, and `create_booking`.
7. **Payment Instructions & Policy Text**: Where do `payment_instructions` and owner-approved policy texts (`terms`, `privacy`, `refund_and_cancellation`) come from? They are not currently in `agency_settings`.
8. **Travel Types (`Hotel` and `Other`)**: `bookings.travel_type` currently allows `Flight`, `Train`, `Bus`, `Hotel`, and `Other`. The frontend only offers `Train`, `Flight`, and `Bus`. Is that fine?
