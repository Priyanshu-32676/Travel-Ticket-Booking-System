# Frontend–Backend Integration Matrix

| Feature | Frontend Route | Frontend Component / Service | Database Table | RPC / Edge Function | Backend Status | Frontend Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Auth (SignUp/Login/Reset) | `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | `AuthPages` | `auth.users`, `profiles`, `user_roles` | Supabase Auth + `handle_new_user` | Deployed (Phase 3) | Implemented (untested) |
| Create Booking | `/customer/bookings/new` | `NewBookingPage.jsx` / `bookingService.js:49` | `bookings`, `passengers` | `create_booking` | Deployed (Phase 4) | Implemented (untested) |
| Booking Review & Quotations | `/admin/bookings/:id`, `/admin/quotations` | `adminService.js:246,419,438,451` | `bookings`, `quotations` | `start_booking_review`, `create_quotation`, `send_quotation`, `expire_quotations` | Deployed (Phase 4) | Implemented (untested) |
| Payment Submission & Receipt | `/customer/bookings/:id` | `bookingService.js` | `payments`, `payment_receipts` | `submit_payment`, `get_signed_download_url` | Deployed (Phase 5) | Implemented (untested) |
| Payment Verification | `/admin/payments` | `adminService.js:517,530,543` | `payments`, `bookings` | `start_payment_verification`, `verify_payment`, `reject_payment` | Deployed (Phase 5) | Implemented (untested) |
| Ticket Delivery & Confirm | `/admin/tickets`, `/customer/tickets` | `adminService.js:259,272` | `tickets`, `bookings` | `start_booking_processing`, `upload_confirmed_ticket`, `confirm_booking` | Pending (Phase 6) | Blocked by Phase 6 |
| Agency Settings & Invites | `/admin/settings` | `adminService.js:639` | `agency_settings`, `admin_invitations` | `update_agency_settings`, `invite_admin`, `accept_admin_invitation` | Pending (Phase 6) | Blocked by Phase 6 |
| Notifications | `/customer/notifications` | `bookingService.js:81` | `notifications` | `mark_notification_read` | Pending (Phase 6) | Partially implemented |
