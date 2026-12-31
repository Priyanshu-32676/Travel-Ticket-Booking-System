import { rideRpc } from './rideRpc';

// Colleges, universities, workplaces and other groups that YatraSetu manages. Closed until the owner opens them.
export async function getRideCommunities() {
  const { data, error } = await rideRpc('get_ride_communities');
  return { data: data ?? { enabled: false, communities: [] }, error };
}
export const joinRideCommunity = (id) => rideRpc('join_ride_community', { p_community_id: id });
export const leaveRideCommunity = (id) => rideRpc('leave_ride_community', { p_community_id: id });

// Reviewers only: the database checks the reviewer list on every call.
export const getRideAdminCommunities = () => rideRpc('get_ride_admin_communities');
export const saveRideCommunity = (c) => rideRpc('save_ride_community', {
  p_id: c.id || null, p_name: c.name, p_kind: c.kind, p_city: c.city, p_state: c.state, p_active: c.is_active, p_places: c.places,
});
export const reviewCommunityMember = (id, decision, reason = null) => rideRpc('review_college_verification', { p_verification_id: id, p_decision: decision, p_reason: reason });
export const removeCommunityMember = (id, reason) => rideRpc('revoke_college_verification', { p_verification_id: id, p_reason: reason });
