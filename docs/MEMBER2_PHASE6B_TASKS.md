# Member 2 Phase 6B Integration Tasks (IMPLEMENTED — NOT YET DEPLOYED)

1. **Berth Preference (`NewBookingPage.jsx`)**: Include `berth_preference` inside each passenger object in `create_booking({ ..., p_passengers })`.
2. **Admin UPI & QR (`AdminSettingsPage.jsx`)**: Call `get_my_payment_details()`, `update_my_payment_details({ p_account_holder_name, p_upi_id })`, and `upload_admin_payment_qr` (`FormData` with `file`).
3. **Quotation QR Display (`BookingDetailsPage.jsx`)**: Call `get_signed_download_url({ quotation_id })` for `payment_pending` quotations.
4. **Ticket Upload with Cost (`AdminTicketsPage.jsx`)**: Include `actual_ticket_cost` in `upload_confirmed_ticket` `FormData`.
5. **Revenue Dashboard (`AdminReportsPage.jsx`)**: Call `get_admin_revenue_report({ p_start_date, p_end_date, p_admin_id, p_travel_type, p_limit, p_offset })`.
6. **Public Contact & Info (`HomePage.jsx`, `ContactPage.jsx`)**: Call `get_primary_admin_contact()` and `get_public_agency_info()`.
