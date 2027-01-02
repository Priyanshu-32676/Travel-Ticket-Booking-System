# Automated payment change inventory

## Database and scheduling

- `supabase/migrations/20270103100000_automated_payment_receipts.sql`
- `supabase/scripts/setup_receipt_cron.sql`
- `supabase/config.jsonc`

## Edge Functions

- `supabase/functions/_shared/razorpay.ts`
- `supabase/functions/_shared/paymentReceiptPdf.ts`
- `supabase/functions/_shared/receiptFonts.ts`
- `supabase/functions/_shared/receiptLogo.ts`
- `supabase/functions/_shared/receipt-font/LICENSE`
- `supabase/functions/_shared/razorpay.test.ts`
- `supabase/functions/_shared/email/templates.ts`
- `supabase/functions/_shared/email/types.ts`
- `supabase/functions/create_razorpay_order/index.ts`
- `supabase/functions/verify_razorpay_payment/index.ts`
- `supabase/functions/razorpay_webhook/index.ts`
- `supabase/functions/generate_payment_receipt/index.ts`
- `supabase/functions/get_signed_download_url/index.ts`
- `supabase/functions/process_email_outbox/index.ts`
- `supabase/functions/submit_payment/index.ts`
- `supabase/functions/upload_admin_payment_qr/index.ts`
- `supabase/functions/upload_agency_asset/index.ts`

## Frontend

- `src/components/payment/PaymentHistory.jsx`
- `src/components/payment/PaymentMonitoring.jsx`
- `src/components/payment/PaymentSuccess.jsx`
- `src/components/payment/RecentPayments.jsx`
- `src/components/payment/RazorpayCheckout.jsx`
- `src/components/history/HistoryBrowser.jsx`
- `src/components/layout/AdminSidebarLayout.jsx`
- `src/components/layout/CustomerLayout.jsx`
- `src/pages/admin/AdminBookingDetailPage.jsx`
- `src/pages/admin/AdminDashboardPage.jsx`
- `src/pages/admin/AdminPaymentsPage.jsx`
- `src/pages/admin/AdminQuotationsPage.jsx`
- `src/pages/admin/AdminSettingsPage.jsx`
- `src/pages/customer/BookingDetailsPage.jsx`
- `src/pages/customer/CustomerDashboardPage.jsx`
- `src/pages/customer/CustomerPaymentsPage.jsx`
- `src/pages/customer/PaymentSuccessPage.jsx`
- `src/routes/AppRoutes.jsx`
- `src/services/automatedPaymentService.js`
- `src/services/bookingService.js`
- `src/services/digitalReceiptService.js`

## Tests and documentation

- `package.json` and `package-lock.json`
- `src/test/paymentReceiptUi.test.jsx`
- `tests/paymentMigration.mjs`
- `tests/paymentPdf.mjs`
- `tests/paymentDeno.ts`
- `docs/AUTOMATED_RAZORPAY_RECEIPTS.md`
- `docs/AUTOMATED_RAZORPAY_FILES.md`

The earlier uncommitted admin activity migration was renamed from
`20270102090000_admin_activity_history.sql` to
`20270102100000_admin_activity_history.sql` to avoid a duplicate migration version.
Other pre-existing workspace changes were retained.
