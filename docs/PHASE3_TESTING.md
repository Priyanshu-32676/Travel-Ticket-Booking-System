# Phase 3 Manual Authentication & Security Test Plan

## 1. Prerequisites
- Hosted Supabase project: `fzrmbcinmqgiwwjirnax`
- `Confirm email` enabled in `Authentication > Providers > Email`
- Site URL & Redirect URLs configured in `Authentication > URL Configuration`
- Use disposable test emails and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` only (never `service_role`).

## 2. Test Cases
1. **Customer Signup & Forged Admin Metadata**: Call `supabase.auth.signUp({ email, password, options: { data: { full_name: 'Test User', role: 'admin' } } })`. Verify `profiles` row is created and `user_roles.role` is `'customer'`.
2. **Email Verification & Unverified Restriction**: Before clicking the verification link, attempt `supabase.from('agency_settings').select('*')` -> must return 0 rows. After verifying email, it succeeds.
3. **Login / Logout / Password Recovery**: Test `signInWithPassword`, `signOut`, `resetPasswordForEmail`, and `updateUser({ password })`.
4. **Cross-Customer & Escalation Denial**: Attempt `supabase.from('user_roles').insert({ user_id, role: 'admin' })` or `supabase.from('profiles').update({ id: otherId })` -> must fail with permission denied.
5. **Audit Logs & Invitations Denial**: Attempt `supabase.from('audit_logs').select('*')` and `supabase.from('admin_invitations').select('*')` -> must fail with permission denied.
