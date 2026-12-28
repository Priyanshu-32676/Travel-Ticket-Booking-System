# Notifications & Realtime Guide (Member 2)

```javascript
// Mark notification as read
await supabase.rpc('mark_notification_read', { p_notification_id: notificationId });

// Realtime subscription (cleanup on unmount/logout)
const channel = supabase
  .channel('user-notifications')
  .on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
    (payload) => onNewNotification(payload.new)
  )
  .subscribe();

// Cleanup
supabase.removeChannel(channel);
```
