import { supabase } from '../lib/supabase';
import { rideRpc } from './rideRpc';

// Choices about e-mail and browser notices, invitations, codes by SMS, and the administrator's view of all messages.
const rows = async (call) => { const { data, error } = await call; return { data: data ?? [], error }; };
export const getNoticeSettings = () => rideRpc('get_my_ride_notice_settings');
export const setNoticeSetting = (name, on) => rideRpc('set_my_ride_notice_setting', { p_name: name, p_on: on });
export const markAllNoticesRead = () => rideRpc('mark_all_ride_notices_read');
export const getMyInvite = () => rideRpc('get_my_ride_invite');
export const reportDriverAbsent = (id) => rideRpc('report_driver_absent', { p_booking_id: id });

// The code of an invitation stays on the device until the person joins.
const INVITE = 'ridemate-invite';
export function rememberInvite(code) { try { if (/^[a-z0-9]{10}$/.test(code ?? '')) localStorage.setItem(INVITE, code); } catch { /* private mode */ } }
export function invitedBy() { try { return localStorage.getItem(INVITE); } catch { return null; } }
export async function spendInvite() {
  const code = invitedBy();
  if (!code) return;
  try { localStorage.removeItem(INVITE); } catch { /* private mode */ }
  await rideRpc('use_ride_invite', { p_code: code });
}

async function phoneCode(body) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await supabase.functions.invoke('ridemate_phone_code', { body });
  if (!error) return { data, error: null };
  const answer = await error.context?.json?.().catch(() => null);
  return { data: null, error: answer?.message || 'The code could not be sent. Please try again later.' };
}
export const sendPhoneCode = () => phoneCode({});
export const getSmsState = () => phoneCode({ check: true });
export const confirmPhoneCode = (code) => rideRpc('confirm_ride_phone_code', { p_code: code });

export const getCommunication = () => rideRpc('get_ride_communication');
export const setCommunication = (c, note = null) => rideRpc('set_ride_communication', { p_email: c.email ?? null, p_push: c.push ?? null, p_sms: c.sms ?? null, p_unpaid_limit: c.limit ?? null, p_unpaid_days: c.days ?? null, p_note: note });
export const getDeliveries = (channel, status, offset = 0) => rows(rideRpc('get_ride_deliveries', { p_channel: channel || null, p_status: status || null, p_offset: offset }));
export const retryDelivery = (id) => rideRpc('retry_ride_delivery', { p_id: id });
export const getUnpaidRides = (offset = 0) => rows(rideRpc('get_ride_unpaid', { p_offset: offset }));
export const sendAnnouncement = (a) => rideRpc('send_ride_announcement', { p_kind: a.kind, p_audience: a.audience, p_title: a.title, p_body: a.body, p_link: a.link || null });
export const withdrawAnnouncement = (id) => rideRpc('withdraw_ride_announcement', { p_id: id });
export const sendTestNotice = () => rideRpc('send_ride_test_notice');
