# Phase 13C.2 — Dynamic Admin Policy Management

- **Component**: `src/components/admin/AdminPolicyManager.jsx` integrated into `src/pages/admin/AdminSettingsPage.jsx`.
- **Capabilities**:
  - Separate tabs for Terms and Conditions (`terms_and_conditions`), Privacy Policy (`privacy_policy`), and Refund and Cancellation Policy (`refund_policy`).
  - Character count, unsaved changes indicator, safe plain-text preview, local admin-only draft saving (`localStorage`), and confirmation dialog before publishing to `agency_settings`.
  - Publishing one policy updates only that column without overwriting other policies or unrelated agency settings.
