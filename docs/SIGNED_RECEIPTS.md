# Signed receipts

The existing Razorpay capture handler records verified payments through PostgreSQL. The receipt worker renders a PDF with the original header logo bundled in `_shared/receiptLogo.ts`, which matches `src/assets/logo.png`. It now signs a versioned payload containing the SHA-256 of the final PDF using ECDSA P-256 and SHA-256. The signature is detached and stored with the document record. This is an organizational signature verified by this application, not an Acrobat certificate signature or a government-certified signature.

The worker stores originals in the private `payment-receipts` bucket. A document becomes issued only after signing and storage succeed. A failed job is retried without changing the captured payment. A retry checks the staged hash and signature. Download links expire after 60 seconds. Customer and admin access is checked in Edge Functions. Existing unsigned receipts remain available and are labeled legacy. Reissuing creates a new document and preserves the old one. Admin revocation and reissue require a reason and are audited.

The bundled fonts cover Latin and Devanagari. A receipt containing an unsupported character remains queued for retry instead of silently replacing the character in a signed document. Add a licensed font covering the required script before issuing such receipts.

Refund acknowledgements are queued when a manual refund case becomes REFUNDED. Provider-processed and manually recorded external refunds are labeled separately. No refund is initiated by the receipt system. Existing completed cases are queued with the actual new signing time.

The public `/verify-receipt` page verifies the registered signature using the trusted historical key registry. The QR contains only a random token. Selecting the original PDF calculates its hash in the browser and sends only the hash for comparison. A QR scan alone verifies the record and cannot establish PDF integrity. Public responses omit customer and booking details. Rate limits are applied in PostgreSQL.

## Local checks

Run `npm run test:signed-receipts`, `npm run test:payments`, `npm run test:refund-cases`, `npm run test:db`, `npm test`, `npm run lint` and `npm run build`. To regenerate marked offline samples, run `node tests/signedReceipts.mjs --samples`. Run `npm run test:sample-receipts` to verify their detached signatures and `npm run test:receipt-qr` to decode their rendered QR codes. The QR test requires Poppler's `pdftoppm`. The sample manifest contains only a test public key, detached signatures and test metadata. Its QR tokens are not registered on production. Run `node scripts/test-e2e-local.mjs` for browser tests against an isolated local Vite server with a placeholder Supabase URL.

## Signing keys

The key generator uses Node's built-in cryptography, exports PKCS#8 and SPKI as base64, self-tests the pair and refuses to overwrite an existing directory. Choose an existing private, non-synchronized parent directory outside every Git worktree. On Windows, check the parent directory's NTFS permissions before generating keys. Do not put keys in this repository, OneDrive, shared folders, terminal history or screenshots.

For example, in PowerShell, after selecting a private parent directory:

```powershell
$keyDir = Join-Path $env:LOCALAPPDATA ("YatraSetu-Receipt-" + [guid]::NewGuid().ToString())
node scripts/generate-receipt-signing-key.mjs --out $keyDir
```

The script refuses paths inside Git worktrees or OneDrive. If your user profile itself is a Git worktree, use a private directory on another local volume outside that worktree. The generated `receipt-signing.env` contains the private key. Never print its contents. Keep an encrypted backup with restricted access. Development tests generate ephemeral keys in memory and do not require production secrets.

For production, create a **new** key in an approved private location. Do not overwrite an existing signing key. After explicit approval, configure the three Supabase secrets from the private file.

```powershell
$projectRef = "<SUPABASE_PROJECT_REF>"
supabase secrets set --project-ref $projectRef --env-file (Join-Path $keyDir "receipt-signing.env")
```

The worker validates the key pair and registers its public key by ID. For rotation, generate a new key and ID, retain old public registry entries, and update the three secrets together after approval. Previously staged and issued documents continue to verify against their historical public keys. Restrict access to the private key and retain backups according to your organization’s key policy.

## Deployment commands

These commands change the linked environment. Obtain approval before running them. Test in a separate Supabase project first. Review all pending migrations, including the existing automated receipt and manual refund migrations.

```powershell
$projectRef = "<SUPABASE_PROJECT_REF>"
supabase link --project-ref $projectRef
supabase migration list
supabase db push --dry-run
# After approval and review of the dry run:
supabase db push
supabase functions deploy generate_payment_receipt --project-ref $projectRef --no-verify-jwt
supabase functions deploy verify_receipt --project-ref $projectRef --no-verify-jwt
supabase functions deploy signed_receipt_actions --project-ref $projectRef
supabase functions deploy get_signed_download_url --project-ref $projectRef
supabase functions deploy manage_refund_case --project-ref $projectRef
```

The existing receipt worker also needs `RECEIPT_WORKER_SECRET`. Its scheduled retry uses the Vault secrets `project_url` and `receipt_worker_secret`, as documented in `AUTOMATED_RAZORPAY_RECEIPTS.md`. If the scheduler is not already configured, review and run `supabase/scripts/setup_receipt_cron.sql` in the SQL editor after approval. Deploy the frontend to Netlify after the backend is ready. The existing `netlify.toml` SPA redirect supports direct verification links.

After deployment in staging, test a Razorpay test-mode payment, receipt download and QR scan, a modified PDF, cross-account access denial, a manually recorded refund, worker retry and key rotation. Do not initiate real payments or refunds for verification.
