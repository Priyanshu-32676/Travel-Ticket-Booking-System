import { POLICY_VERSION } from '../content/ridemate/version';
import { withAcceptance } from './ridePolicyService';
import { rideRpc } from './rideRpc';

// details: legal_name, date_of_birth, city, state, member_category, accept_safety and, for students, the college fields.
export async function registerRideMember({ displayName, acceptTerms, acceptPrivacy, details = null }) {
  return withAcceptance('join', null, () => rideRpc('register_ride_member', { p_display_name: displayName, p_terms_version: POLICY_VERSION, p_accept_terms: Boolean(acceptTerms), p_accept_privacy: Boolean(acceptPrivacy), p_details: details }));
}
export const getMyRideProfile = () => rideRpc('get_my_ride_profile');
// Everything about the member's own verification in one answer: details, checks, vehicles, requests, badges and history.
export const getMyRideVerification = () => rideRpc('get_my_ride_verification');
export const updateRideProfile = ({ displayName, details = null }) => rideRpc('update_ride_profile', { p_display_name: displayName, p_details: details });
export const acceptRideDriverRules = () => withAcceptance('driver', null, () => rideRpc('accept_ride_driver_rules'));
export const getRideEligibility = () => rideRpc('get_ride_eligibility');
export const deactivateRideMembership = () => rideRpc('deactivate_ride_membership');
export const exportMyRideData = () => rideRpc('export_my_ride_data');
// really = false: only what would happen, and what stops it.
export const eraseRideMember = (userId, reason = '', really = false) => rideRpc('erase_ride_member', { p_user: userId, p_reason: reason, p_really: really });
