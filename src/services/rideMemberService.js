import { rideRpc } from './rideRpc';

export async function registerRideMember({ displayName, termsVersion = 'v1', acceptTerms, acceptPrivacy }) {
  return rideRpc('register_ride_member', {
    p_display_name: displayName,
    p_terms_version: termsVersion,
    p_accept_terms: Boolean(acceptTerms),
    p_accept_privacy: Boolean(acceptPrivacy),
  });
}

export async function getMyRideProfile() {
  return rideRpc('get_my_ride_profile');
}

export async function updateRideProfile({ displayName, profilePhotoPath = null }) {
  return rideRpc('update_ride_profile', {
    p_display_name: displayName,
    p_profile_photo_path: profilePhotoPath,
  });
}

export async function getRideEligibility() {
  return rideRpc('get_ride_eligibility');
}

export async function deactivateRideMembership() {
  return rideRpc('deactivate_ride_membership');
}
