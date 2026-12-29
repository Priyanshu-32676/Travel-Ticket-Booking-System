import { supabase } from '../lib/supabase';

export async function registerRideMember({ displayName, termsVersion = 'v1', acceptTerms, acceptPrivacy }) {
  const { data, error } = await supabase.rpc('register_ride_member', {
    p_display_name: displayName,
    p_terms_version: termsVersion,
    p_accept_terms: Boolean(acceptTerms),
    p_accept_privacy: Boolean(acceptPrivacy),
  });
  return { data, error: error?.message ?? null };
}

export async function getMyRideProfile() {
  const { data, error } = await supabase.rpc('get_my_ride_profile');
  return { data, error: error?.message ?? null };
}

export async function updateRideProfile({ displayName, profilePhotoPath = null }) {
  const { data, error } = await supabase.rpc('update_ride_profile', {
    p_display_name: displayName,
    p_profile_photo_path: profilePhotoPath,
  });
  return { data, error: error?.message ?? null };
}

export async function getRideEligibility() {
  const { data, error } = await supabase.rpc('get_ride_eligibility');
  return { data, error: error?.message ?? null };
}

export async function deactivateRideMembership() {
  const { data, error } = await supabase.rpc('deactivate_ride_membership');
  return { data, error: error?.message ?? null };
}
