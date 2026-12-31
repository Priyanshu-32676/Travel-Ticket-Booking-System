# Historical receipt migration

The migration scans payment records in stable, bounded pages. Only verified payments
with a Razorpay reference and a matching, captured gateway response are queued.
Records without evidence are reported with a reason. The gateway requests are reads.
The job preserves original files, records its decisions, and never resends historical
emails. A signed version becomes the default download after issuance. Legacy receipt
numbers remain available for superseded-status checks.

Run the Edge Function with the Vault `receipt_worker_secret` in the process environment
and the confirmed project URL in `SUPABASE_URL`. Never commit or print the secret.
The default command performs a read-only dry run. After reviewing its counts, use
`node scripts/migrate-historical-receipts.mjs --queue --confirm`. Repeating the
command is safe. A failed page can be resumed with `--after <cursor>` when provided
by the script. The receipt worker processes queued documents and retries failures
through the existing cron job.

Inspect aggregate progress with a privileged SQL session:

```sql
SELECT j.outcome, j.reason, d.state, count(*)
FROM public.historical_receipt_jobs j
LEFT JOIN public.signed_receipt_documents d ON d.id=j.document_id
GROUP BY j.outcome,j.reason,d.state ORDER BY 1,2,3;
```

Inspect `signed_receipt_documents.attempts` and `receipt_document_events` for
issuance retries. Resolve missing gateway evidence manually before any reissue.
Run `scripts/run-historical-receipts.ps1 -Verify` to compare stored PDF bytes
with their registered hashes and verify the detached signatures in the backend.
Only aggregate results are returned.
The signing key is stored in Edge secrets, and historical public keys remain in
the registry. The signature is detached and verified by the application.

## Recovery

The migrations preserve payment and original receipt files. If issuance fails,
pause the receipt cron job, retain the signed-document and audit tables, and restore
the previous Edge Function versions from the deployment backup or redeploy the
previous Git revision. Resume only after checking the signing configuration and
pending queue. Prefer a forward migration for schema corrections. Do not reset
the database or delete receipt objects. Reverting the frontend alone does not
revert the backend.
