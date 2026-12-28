# Phase 6 Testing Guide

1. **Ticket Flow**: `start_booking_processing` -> `upload_confirmed_ticket` -> `confirm_booking` -> `get_signed_download_url({ ticket_id })`.
2. **Agency Settings**: `update_agency_settings` -> `upload_agency_asset` -> `get_signed_download_url({ agency_asset: 'payment_qr' })`.
3. **Notifications**: `mark_notification_read` + Realtime `INSERT` subscription.
4. **Admin Invitations**: `invite_admin` -> `accept_admin_invitation` (verify replay, expiry, and email mismatch rejections).
