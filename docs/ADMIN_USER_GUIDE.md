# Admin User Guide — YatraSetu Travels

1. **Provisioning**: Admins are provisioned via `supabase/scripts/provision_first_admin.sql` and `provision_additional_admin.sql` in the SQL Editor.
2. **Payment Setup**: Configure UPI ID via `update_my_payment_details` and upload QR via `upload_admin_payment_qr` before sending quotations.
3. **Workflow**: Claim booking (`start_booking_review`) → Create & send quotation (`create_quotation`, `send_quotation`) → Verify payment (`start_payment_verification`, `verify_payment`) → Process & confirm (`start_booking_processing`, `confirm_booking`) → Upload/replace ticket (`upload_confirmed_ticket`, `replace_confirmed_ticket`).
