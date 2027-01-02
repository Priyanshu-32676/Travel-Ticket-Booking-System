# RideMate policy drafts

The drafts now live in one place, so that the website and the review copy cannot differ:

- **Texts:** `src/content/ridemate/*.md` (32 policies in 7 files). On the website: `/ridemate/policies`, marked as drafts that wait for a qualified Indian lawyer.
- **What RideMate does and does not do:** `src/content/ridemate/limits.js`. The terms, the front page and the Safety Centre all use this list.
- **What a member confirms at each step, and the version:** `src/content/ridemate/version.js` and `consent.jsx`. The database keeps who confirmed what, which version, and when.
- **What is still missing before launch:** [COMPLIANCE_CHECKLIST.md](COMPLIANCE_CHECKLIST.md)

## Changing a text

1. Change the `.md` file. Fill in the [brackets] only with facts.
2. Give `POLICY_VERSION` and `POLICY_DATE` in `version.js` a new value, and set `ride_feature_flags.policy_version` to the same value in a migration. From then on every step asks for the new version.
3. A test compares the texts with a fingerprint and fails until the version is changed too.
4. After the lawyer has approved: remove "-draft" from the version and the draft notice in `RideMatePoliciesPage.jsx`, and record the approval in RideMate Admin > Legal requirements.
