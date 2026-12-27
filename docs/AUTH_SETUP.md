# Authentication & Role Setup Guide

## 1. Supabase Dashboard Configuration
- **Email Provider**: Enabled (`Authentication > Providers > Email`).
- **Confirm Email**: **Enabled** (unverified accounts are blocked by `private.is_authenticated_verified()`).
- **Site URL**: `<FRONTEND_PRODUCTION_URL>` (e.g., `http://localhost:5173` during local dev).
- **Redirect URLs**: Add `<FRONTEND_DEV_URL>/**` and `<FRONTEND_PRODUCTION_URL>/**` for email confirmation and password recovery.
- **Session Persistence**: Enabled via `@supabase/supabase-js` (`persistSession: true`, `autoRefreshToken: true`).

## 2. Frontend Environment Variables
```env
VITE_SUPABASE_URL=https://fzrmbcinmqgiwwjirnax.supabase.co
VITE_SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
```
*Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code.*

## 3. First-Admin Provisioning
1. Register the owner account via Supabase Auth and verify its email.
2. Copy the user's UUID from `Authentication > Users`.
3. Run `supabase/scripts/provision_first_admin.sql` in the Supabase SQL Editor with that UUID.

## 4. JavaScript Integration Examples (Member 2)

```javascript
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// 1. Sign Up (always creates a customer)
export async function signUp(email, password, fullName, phone) {
  return supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, phone } },
  });
}

// 2. Sign In
export async function signIn(email, password) {
  return supabase.auth.signInWithPassword({ email, password });
}

// 3. Sign Out
export async function signOut() {
  return supabase.auth.signOut();
}

// 4. Session & User
export const getSession = () => supabase.auth.getSession();
export const getUser = () => supabase.auth.getUser();
export const onAuthStateChange = (cb) => supabase.auth.onAuthStateChange(cb);

// 5. Password Recovery & Update
export const resetPassword = (email) =>
  supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });

export const updatePassword = (password) =>
  supabase.auth.updateUser({ password });

// 6. Read Own Profile & Role
export async function getOwnProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  return supabase.from('profiles').select('*').eq('id', user.id).single();
}

export async function getOwnRole() {
  const { data: { user } } = await supabase.auth.getUser();
  return supabase.from('user_roles').select('role').eq('user_id', user.id).single();
}
```
