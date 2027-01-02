import { supabase } from '../lib/supabase';
import { callFunction } from './rideDocumentService';
import { withAcceptance } from './ridePolicyService';
import { NO_CONNECTION, readableRideError, rideRpc } from './rideRpc';

const listOf = async (promise) => {
  const { data, error } = await promise;
  return { data: data ?? [], error };
};

export const requestRideBooking = ({ rideId, seats, pickup, drop, note, idempotencyKey }) => withAcceptance('booking', rideId, () => rideRpc('request_ride_booking', {
  p_ride_id: rideId,
  p_seats: Number(seats),
  p_pickup_name: pickup.displayName,
  p_pickup_lat: pickup.latitude,
  p_pickup_lon: pickup.longitude,
  p_drop_name: drop.displayName,
  p_drop_lat: drop.latitude,
  p_drop_lon: drop.longitude,
  p_note: note || null,
  p_idempotency_key: idempotencyKey,
}));
export const respondRideBooking = (id, accept, reason = null) => rideRpc('respond_ride_booking', { p_booking_id: id, p_accept: accept, p_reason: reason });
export const cancelRideBooking = (id, reason) => rideRpc('cancel_ride_booking', { p_booking_id: id, p_reason: reason });
export const advanceRideBooking = (id, status) => rideRpc('advance_ride_booking', { p_booking_id: id, p_status: status });
export const issueRideStartCode = (id) => rideRpc('issue_ride_start_code', { p_booking_id: id });
export const verifyRideStartCode = (id, code) => rideRpc('verify_ride_start_code', { p_booking_id: id, p_code: code });
export const submitRideReview = (id, rating, comment) => rideRpc('submit_ride_review', { p_booking_id: id, p_rating: rating, p_comment: comment || null });

export const getMyRideBookings = (role = 'passenger', offset = 0) => listOf(rideRpc('get_my_ride_bookings', { p_as: role, p_offset: offset }));
export async function getRideBooking(id) {
  const { data, error } = await rideRpc('get_my_ride_bookings', { p_as: 'passenger', p_booking_id: id });
  return { data: data?.[0] ?? null, error: error || (data?.[0] ? null : 'Booking not found.') };
}

async function table(run) {
  if (!supabase) return { data: null, error: 'RideMate is not connected in this environment.' };
  const { data, error } = await run(supabase);
  return { data, error: readableRideError(error?.message) };
}

// Unread messages, new notifications, seat requests waiting for me as a driver, and drivers who invited me.
export const getRideCounts = () => rideRpc('get_my_ride_counts');
export const getRideConversations = (offset = 0) => listOf(rideRpc('get_my_ride_conversations', { p_offset: offset }));
export const getRideTimeline = (id) => listOf(rideRpc('get_ride_booking_timeline', { p_booking_id: id }));
export const getMyRideReviews = () => listOf(rideRpc('get_my_ride_reviews'));

// Which RideMate features are switched on. Unknown means off.
export async function getRideFlags() {
  const { data } = await table((db) => db.from('ride_feature_flags').select('public_rides_enabled, bookings_enabled, chat_enabled, live_location_enabled, college_rides_enabled, fraud_assistance_enabled, fraud_assistance_max_paise, ride_publishing_enabled, passenger_requests_enabled, maintenance_mode').eq('id', 1).maybeSingle());
  // During maintenance the database refuses everything, so the pages say so instead of failing one by one.
  return data?.maintenance_mode ? { ...data, public_rides_enabled: false, bookings_enabled: false, chat_enabled: false, live_location_enabled: false } : data ?? {};
}

export async function getRideMessages(bookingId) {
  const { data, error } = await table((db) => db.from('ride_messages').select('id, sender_id, body, read_at, created_at')
    .eq('booking_id', bookingId).order('created_at', { ascending: false }).limit(100));
  return { data: (data ?? []).reverse(), error };
}
export const sendRideMessage = (id, body) => rideRpc('send_ride_message', { p_booking_id: id, p_body: body });
export const markRideMessagesRead = (id) => rideRpc('mark_ride_messages_read', { p_booking_id: id });

// The position of the driver with its speed, direction and number, and the places passed before it. ended: the ride does not take positions any more.
export async function shareRidePosition(rideId, fix, trail) {
  if (!supabase) return { data: null, error: NO_CONNECTION };
  const late = new Promise((done) => { setTimeout(() => done({ data: null, error: { message: 'Failed to fetch' } }), 12000); });
  const { data, error } = await Promise.race([supabase.rpc('share_ride_position', { p_ride_id: rideId, p_fix: fix, p_trail: trail }), late]).catch(() => late);
  return { data: data ?? null, error: readableRideError(error?.message), ended: /^(NOT_FOUND|INVALID_STATUS|FEATURE_DISABLED)/.test(error?.message ?? '') };
}
export const getRideTrack = (rideId) => rideRpc('get_ride_track', { p_ride_id: rideId });
// Everything that moves on the map of one ride. The news itself carries the new place, so nothing has to be asked again.
export function subscribeToRideTrack(rideId, { onPosition, onRoute, onState }) {
  if (!supabase) return () => {};
  const mine = (take) => (e) => { const row = e.eventType === 'DELETE' ? e.old : e.new; if (row?.ride_id === rideId) take(e.eventType === 'DELETE' ? null : row); };
  const on = (table, take) => ['postgres_changes', { event: '*', schema: 'public', table, filter: `ride_id=eq.${rideId}` }, mine(take)];
  const channel = supabase.channel(`ride-track-${rideId}-${Math.random().toString(36).slice(2, 8)}`)
    .on(...on('ride_live_locations', onPosition)).on(...on('ride_live_routes', onRoute))
    .subscribe((state) => onState?.(state === 'SUBSCRIBED'));
  return () => { supabase.removeChannel(channel); };
}
export const stopRideLocation = (rideId) => rideRpc('stop_ride_location', { p_ride_id: rideId });

// Calls back when a message or a booking update arrives. Positions have a line of their own (subscribeToRideTrack).
export function subscribeToRideBooking({ bookingId, userId, onMessage, onUpdate, onState }) {
  if (!supabase) return () => {};
  const on = (event, name, filter, handler) => [ 'postgres_changes', { event, schema: 'public', table: name, filter }, handler ];
  let joined = false, sure = true, asking = null, was = null;
  const report = () => {
    const now = joined && sure;
    if (now && was === false) onUpdate?.(); // what came in between
    if (now || was !== null || !sure) was = now;
    onState?.(now);
  };
  const channel = supabase.channel(`ride-booking-${bookingId}`)
    .on(...on('INSERT', 'ride_messages', `booking_id=eq.${bookingId}`, onMessage))
    .on(...on('INSERT', 'ride_notifications', `user_id=eq.${userId}`, onUpdate))
    .subscribe((state) => { joined = state === 'SUBSCRIBED'; if (joined) sure = navigator.onLine !== false; report(); });
  // A line that was cut looks open for up to a minute. Believe it again only when the service has answered.
  const lost = () => { clearInterval(asking); sure = false; report(); };
  const back = () => {
    clearInterval(asking);
    supabase.realtime?.sendHeartbeat?.();
    asking = setInterval(() => { if (!supabase.realtime?.pendingHeartbeatRef) { clearInterval(asking); sure = true; report(); } }, 1500);
  };
  window.addEventListener('offline', lost);
  window.addEventListener('online', back);
  return () => { clearInterval(asking); window.removeEventListener('offline', lost); window.removeEventListener('online', back); supabase.removeChannel(channel); };
}

// Safety
// A call for help and a remark about a review are sent at once. Every other complaint comes with the statement that it is true.
export const submitRideReport = ({ category, details, bookingId = null, block = false }) => {
  const send = () => rideRpc('submit_ride_report', { p_category: category, p_details: details, p_booking_id: bookingId, p_block: block });
  return ['sos', 'review'].includes(category) ? send() : withAcceptance('complaint', bookingId, send);
};
export async function sendRideEvidence(reportId, file) {
  const form = new FormData();
  form.append('report_id', reportId); form.append('file', file);
  return callFunction('ridemate_evidence', form);
}
export const openRideEvidence = (evidenceId) => callFunction('ridemate_evidence', { evidence_id: evidenceId });
export const openRideDispute = (id, details) => withAcceptance('complaint', id, () => rideRpc('open_ride_dispute', { p_booking_id: id, p_details: details }));
export const resolveRideDispute = (reportId, bookingStatus, note) => rideRpc('resolve_ride_dispute', { p_report_id: reportId, p_booking_status: bookingStatus || null, p_note: note });

// Links a traveller gives to family. The link itself is shown once: the database keeps only a hash of it.
export const createTripShare = (id) => rideRpc('create_ride_trip_share', { p_booking_id: id });
export const getTripShares = (id) => listOf(rideRpc('get_ride_trip_shares', { p_booking_id: id }));
export const revokeTripShare = (shareId) => rideRpc('revoke_ride_trip_share', { p_share_id: shareId });
export const getSharedTrip = (token) => rideRpc('get_shared_ride_trip', { p_token: token });

export const getRideBlocks = () => listOf(rideRpc('get_my_ride_blocks'));
export const unblockRideMember = (userId) => rideRpc('unblock_ride_member', { p_user_id: userId });
export const getMyRideReports = () => listOf(rideRpc('get_my_ride_reports'));
export const getEmergencyContacts = () => listOf(table((db) => db.from('ride_emergency_contacts').select('id, name, phone').order('created_at')));
export const addEmergencyContact = (userId, { name, phone }) => table((db) => db.from('ride_emergency_contacts').insert({ user_id: userId, name, phone }));
export const removeEmergencyContact = (id) => table((db) => db.from('ride_emergency_contacts').delete().eq('id', id));

// Reviewers only: the database checks the reviewer list on every call.
export const getRideAdminOverview = () => rideRpc('get_ride_admin_overview');
// kind: members, drivers, vehicles, documents, rides, bookings, requests or audit. 30 rows a page.
export const getRideAdminList = (kind, { status, search, from, to, offset = 0 } = {}) => listOf(rideRpc('get_ride_admin_list', {
  p_kind: kind, p_status: status || null, p_search: search || null, p_from: from || null, p_to: to || null, p_offset: offset,
}));
export const getRideAdminMember = (userId) => rideRpc('get_ride_admin_member', { p_user_id: userId });
export const getRideAdminMetrics = (from, to) => rideRpc('get_ride_admin_metrics', { p_from: from, p_to: to });
export const adminCancelRide = (id, reason) => rideRpc('admin_cancel_ride', { p_ride_id: id, p_reason: reason });
export const getRideAdminReports = (openOnly = true, offset = 0) => listOf(rideRpc('get_ride_admin_reports', { p_open_only: openOnly, p_offset: offset }));
export const updateRideReport = (id, status, note, outcome = null) => rideRpc('update_ride_report', { p_report_id: id, p_status: status, p_note: note, p_outcome: outcome });
export const getRideCleanup = () => rideRpc('get_ride_cleanup');
export const previewRideCleanup = () => rideRpc('preview_ride_cleanup');
export const setRideFeatureFlag = (flag, enabled, note) => rideRpc('set_ride_feature_flag', { p_flag: flag, p_enabled: enabled, p_note: note });
export const setRideRegions = (r) => rideRpc('set_ride_regions', {
  p_states: r.states, p_enabled: r.enabled, p_motorcycle: r.motorcycle, p_scooter: r.scooter, p_car: r.car, p_note: r.note,
});
export const getRideAdminReviews = (offset = 0) => listOf(rideRpc('get_ride_admin_reviews', { p_offset: offset }));
export const setRideReviewHidden = (id, hidden, reason) => rideRpc('set_ride_review_hidden', { p_review_id: id, p_hidden: hidden, p_reason: reason });
export const getGeoUsage = () => rideRpc('get_geo_usage');
export const getRideHealth = () => rideRpc('get_ride_health');
export const checkRideFunctions = () => rideRpc('check_ride_functions');
export const recordRideBackup = (madeOn, sha256, restored) => rideRpc('record_ride_backup', { p_made_on: madeOn, p_sha256: sha256, p_restored: restored });
export const confirmRideMemberPhone = (userId, note) => rideRpc('confirm_ride_member_phone', { p_user_id: userId, p_note: note });

export const getRideUpdates = (offset = 0) => listOf(table((db) => db.from('ride_notifications').select('id, event_type, title, body, link, is_read, created_at').order('created_at', { ascending: false }).range(offset, offset + 29)));
export const markRideUpdatesRead = (ids) => table((db) => db.from('ride_notifications').update({ is_read: true }).in('id', ids));
