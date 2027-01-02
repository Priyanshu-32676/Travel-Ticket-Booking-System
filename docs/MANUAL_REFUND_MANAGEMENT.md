# Manual refund management

Payment collection, capture verification and signed Razorpay webhooks remain automated. Refunds are initiated in the Razorpay Dashboard by an administrator. The application only fetches payment/refund evidence and records reviewed outcomes. It never calls a refund or transfer creation API.

## Workflow

- Customers open **Refund history** or use the link from booking details to request review. A reported debit without a verified capture creates an investigation, with no payable amount. The existing payment retry flow remains available when the gateway confirms no payment is pending.
- An assigned booking administrator can request a review when a ticket cannot be issued. Administrators use **Refund Management** to review, reconcile, approve a full or partial amount, reject with remarks, or await reconciliation.
- For cancellations, the reviewer checks the published policy, confirms the travel cancellation and enters the eligible amount. The published policy is free text, so the application does not infer a cancellation fee formula. Confirming cancellation records the booking status after the administrator attests that travel cancellation has been handled.
- Start processing, issue the approved amount manually against the original payment in Razorpay, then enter the `rfnd_…` ID. The server fetches the refund and checks its payment and amount. Pending refunds remain processing. A signed webhook updates a linked refund when the provider reports its status. Refresh by verifying the ID again if delivery is delayed.
- Acknowledgements are generated on demand for completed cases. They preserve the original payment receipt and distinguish provider-confirmed refunds from manually recorded external transfers.

## Optional external UPI workflow

External transfers are disabled by default. Enable only after checking provider terms, business policy and applicable requirements. Configure `REFUND_EXTERNAL_ENABLED=true` and `REFUND_DESTINATION_ENCRYPTION_KEY` as Edge Function secrets. The latter must be a securely generated, base64-encoded 32-byte AES key. Keep it in a managed secret store, with a recovery and rotation procedure. Never put it in Vite variables or source control.

An administrator must authorize an alternative with a reason. The customer supplies the UPI ID through the authenticated case form. The server encrypts it with AES-GCM, and normal views show a mask. An administrator can reveal it through an audited action and must independently verify the destination before starting an external transfer. The administrator performs the transfer separately, uploads proof, and records the UTR with a bank-review attestation. Proof and UTR are not independent bank verification. The application rechecks Razorpay for pending or processed refunds before external processing and completion. Administrators must also check any bank reversal or activity outside Razorpay.

Legacy refund records remain available through the existing booking screens with masked destinations. Existing legacy UPI values are not re-encrypted automatically. An assigned administrator can reveal an unfinished legacy destination through the audited action when external processing is enabled. New legacy UPI entries are disabled. Review retention and encryption of historical values before enabling external processing.

## Deployment checklist

1. Run `node tests/refundCases.mjs`, `npm test`, `npm run lint` and `npm run build` locally or in staging.
2. Review and apply `20270104100000_manual_refund_cases.sql` in staging first. Obtain approval before applying any production migration.
3. Deploy `manage_refund_case`, `razorpay_webhook` and `process_email_outbox` to the intended Supabase project after the migration. Existing Razorpay and email secrets remain in use. Keep JWT verification enabled for `manage_refund_case` and disabled for the HMAC-authenticated webhook.
4. Verify Razorpay webhook subscriptions include refund events and retain `payment.captured`. Verify the existing email outbox scheduler is running.
5. Deploy the frontend through the existing Netlify pipeline after approval. Test with mocked evidence or Razorpay Test Mode. Do not initiate live transactions for testing.

For a linked **staging** project, review the migration plan and then run the commands below after confirming the project reference. Replace `STAGING_PROJECT_REF` with the staging reference.

```sh
supabase link --project-ref STAGING_PROJECT_REF
supabase db push --dry-run
supabase db push
supabase functions deploy manage_refund_case --project-ref STAGING_PROJECT_REF
supabase functions deploy razorpay_webhook --no-verify-jwt --project-ref STAGING_PROJECT_REF
supabase functions deploy process_email_outbox --project-ref STAGING_PROJECT_REF
```

Use the Supabase dashboard or a secure secret-management process for optional external-refund secrets. Preserve the existing webhook and email scheduler authentication settings. Production requires a separate approval and the correct production project reference.

The new tables deny direct client access. The Edge Function authenticates the caller, and the service-only database operation checks the verified role and ownership. Case changes are audited. Row locks, unique indexes and amount checks prevent conflicting local requests. Out-of-band transfers require the administrator’s reconciliation and cannot be atomically controlled by the application.
