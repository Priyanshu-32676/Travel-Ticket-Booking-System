# Admin Invitation Guide (Member 2)

```javascript
// Invite admin (Admin only, 24h expiry, single-use)
await supabase.functions.invoke('invite_admin', { body: { email } });

// Accept invitation (Authenticated user with matching verified email)
await supabase.functions.invoke('accept_admin_invitation', { body: { token } });
```
