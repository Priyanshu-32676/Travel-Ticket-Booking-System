import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

export async function listNotifications() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      data: [],
      unreadCount: 0,
      error: 'Service configuration is not ready yet. Please try again later.',
    };
  }

  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, booking_id, title, message, is_read, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      return { data: [], unreadCount: 0, error: toFriendlyError(error) };
    }

    const items = (data || []).map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      title: row.title,
      message: row.message,
      isRead: Boolean(row.is_read),
      createdAt: row.created_at,
    }));

    const unreadCount = items.filter((item) => !item.isRead).length;
    return { data: items, unreadCount, error: null };
  } catch (err) {
    return { data: [], unreadCount: 0, error: toFriendlyError(err) };
  }
}

export async function markNotificationRead(notificationId) {
  if (!isSupabaseConfigured || !supabase) {
    return { error: 'Service configuration is not ready yet.' };
  }

  try {
    const { error } = await supabase.rpc('mark_notification_read', {
      p_notification_id: notificationId,
    });
    if (error) {
      return { error: toFriendlyError(error) };
    }
    return { error: null };
  } catch (err) {
    return { error: toFriendlyError(err) };
  }
}
