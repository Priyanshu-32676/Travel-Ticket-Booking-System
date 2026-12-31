import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toFriendlyError } from '../utils/errorMessages';

async function call(name, params) {
  if (!isSupabaseConfigured || !supabase) return { data: null, error: 'Service configuration is not ready yet. Please try again later.' };
  try {
    const { data, error } = await supabase.rpc(name, params);
    return { data: error ? null : data, error: error ? toFriendlyError(error) : null };
  } catch (err) {
    return { data: null, error: toFriendlyError(err) };
  }
}

export const getBusReminder = () => call('bus_waitlist', {});
export const setBusReminder = (on) => call('bus_waitlist', { p_on: on });
export const getServiceSettings = () => call('get_service_settings', {});
export const setBusBookings = (on, note) => call('set_bus_bookings', { p_on: on, p_note: note || null });
export const reviseQuotation = (id, reason) => call('revise_quotation', { p_quotation_id: id, p_reason: reason?.trim() || null });
export const extendQuotation = (id, until) => call('extend_quotation', { p_quotation_id: id, p_valid_until: new Date(until).toISOString() });
