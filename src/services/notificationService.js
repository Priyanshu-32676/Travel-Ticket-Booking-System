// Notification queries and Realtime subscriptions will be wired once
// docs/DATABASE_SCHEMA.md and docs/BACKEND_CONTRACT.md are provided.

export async function listNotifications() {
  return {
    data: [],
    unreadCount: 0,
    error: null,
  };
}

export async function markNotificationRead() {
  return {
    error: 'Unable to update notification right now.',
  };
}

export async function markAllNotificationsRead() {
  return {
    error: 'Unable to update notifications right now.',
  };
}
