// The scheduled jobs of the server, in words for administrators.
export const JOBS = {
  'ridemate-expire-outdated-rides-every-15-minutes': 'Close old rides, requests and chat', 'ridemate-document-expiry-daily': 'Check when documents end',
  'ridemate-payment-sync-every-5-minutes': 'Check payments with Razorpay', 'ridemate-reminders-every-15-minutes': 'Send ride reminders', 'ridemate-deliveries-every-minute': 'Send e-mails and browser notices', 'ridemate-payment-reminder-daily': 'Remind passengers of unpaid rides',
  'ridemate-policy-reminder-daily': 'Remind members of the policies', 'ridemate-account-actions-every-15-minutes': 'End timed suspensions', 'ridemate-clean-geo-hourly': 'Empty the map cache', 'ridemate-clean-up-nightly': 'Count or delete old records', 'ridemate-clean-files-nightly': 'Delete old pictures',
  'process-email-outbox-every-minute': 'Send ticket e-mails', 'ridemate-health-twice-an-hour': 'Look at the health of the system',
};
