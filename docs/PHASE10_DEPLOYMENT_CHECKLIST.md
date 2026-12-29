# Phase 10 Deployment Checklist

- [ ] Verify `feature/direct-payment-email-notifications` branch and `fzrmbcinmqgiwwjirnax` project link.
- [ ] Confirm `supabase db push --remote --dry-run` shows only `20261231090000_direct_payment_and_email_outbox.sql` pending.
- [ ] Apply migration: `npx.cmd supabase db push --remote --yes`.
- [ ] Configure Brevo secrets (`BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`, `APP_BASE_URL`).
- [ ] Deploy `process_email_outbox` Edge Function.
- [ ] Verify `BookingDetailsPage.jsx` build and deploy frontend to Netlify.
