import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

const unavailable = 'Service configuration is not ready yet. Please try again later.';

export async function getDashboardAnnouncement() {
  if (!isSupabaseConfigured || !supabase) return { data: null, error: unavailable };
  try {
    const { data, error } = await supabase
      .from('dashboard_announcement')
      .select('message, updated_at')
      .maybeSingle();
    return error ? { data: null, error: toFriendlyError(error) } : { data, error: null };
  } catch (error) {
    return { data: null, error: toFriendlyError(error) };
  }
}

export async function setDashboardAnnouncement(message) {
  if (!isSupabaseConfigured || !supabase) return { error: unavailable };
  try {
    const { error } = await supabase.rpc('set_dashboard_announcement', {
      p_message: message.trim() || null,
    });
    return { error: error ? toFriendlyError(error) : null };
  } catch (error) {
    return { error: toFriendlyError(error) };
  }
}
