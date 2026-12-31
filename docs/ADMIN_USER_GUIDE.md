# Admin User Guide — YatraSetu Travels

1. **Provisioning**: Admins are provisioned via `supabase/scripts/provision_first_admin.sql` and `provision_additional_admin.sql` in the SQL Editor.
2. **Payment Setup**: Configure UPI ID via `update_my_payment_details` and upload QR via `upload_admin_payment_qr` before sending quotations.
3. **Workflow**: Claim booking (`start_booking_review`) → Create & send quotation (`create_quotation`, `send_quotation`) → Verify payment (`start_payment_verification`, `verify_payment`) → Process & confirm (`start_booking_processing`, `confirm_booking`) → Upload/replace ticket (`upload_confirmed_ticket`, `replace_confirmed_ticket`).

## Coupons, campaigns and website texts

Only a Super Admin can change these pages. Other administrators can look at them.

- **Coupons** (`/admin/coupons`): a new coupon is saved switched off. "Turn on" asks you to confirm that it is you; "Pause" works at once. A discount is taken from the service charge (train, flight) or the platform fee (RideMate). A ticket price or a driver share is never lowered. A coupon that goes beyond the service charge of a ticket needs a budget and stops when the budget is used up. The discount is fixed when the payment page opens. An unpaid, cancelled or expired booking gives the use back.
- **Campaigns** (`/admin/campaigns`): banners with a start and an end in Indian time. The New Year 2027 banner is prepared and switched off.
- **Website and app** (`/admin/website`): announcement, maintenance notice, WhatsApp, working hours, social links, app link, bus text and the order of the services. Plain text only; links only to the named websites.
