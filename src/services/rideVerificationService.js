import { supabase } from '../lib/supabase';
import { readableRideError } from './rideRpc';

export async function getPendingRideVerifications() {
  const { data, error } = await supabase.rpc('get_pending_ride_verifications');
  return { data, error: error?.message ?? null };
}

export async function reviewRideDocument(documentId, decision, rejectionReason = null) {
  const { data, error } = await supabase.rpc('review_ride_document', {
    p_document_id: documentId,
    p_decision: decision,
    p_rejection_reason: rejectionReason,
  });
  return { data, error: error?.message ?? null };
}

export async function reviewRideMembership(userId, decision, reason = null) {
  const { data, error } = await supabase.rpc('review_ride_membership', {
    p_user_id: userId,
    p_decision: decision,
    p_reason: reason,
  });
  return { data, error: readableRideError(error?.message) };
}

export async function reviewRideVehicle(vehicleId, decision, reason = null) {
  const { data, error } = await supabase.rpc('review_ride_vehicle', {
    p_vehicle_id: vehicleId,
    p_decision: decision,
    p_reason: reason,
  });
  return { data, error: error?.message ?? null };
}

export async function suspendRideMember(userId, reason) {
  const { data, error } = await supabase.rpc('suspend_ride_member', {
    p_user_id: userId,
    p_reason: reason,
  });
  return { data, error: error?.message ?? null };
}

export async function reinstateRideMember(userId, reason = 'Reinstated') {
  const { data, error } = await supabase.rpc('reinstate_ride_member', {
    p_user_id: userId,
    p_reason: reason,
  });
  return { data, error: error?.message ?? null };
}

export async function reviewCollegeVerification(verificationId, decision, reason = null) {
  const { data, error } = await supabase.rpc('review_college_verification', {
    p_verification_id: verificationId,
    p_decision: decision,
    p_reason: reason,
  });
  return { data, error: error?.message ?? null };
}

export async function revokeCollegeVerification(verificationId, reason) {
  const { data, error } = await supabase.rpc('revoke_college_verification', {
    p_verification_id: verificationId,
    p_reason: reason,
  });
  return { data, error: error?.message ?? null };
}

export async function getRideVerificationHistory(userId) {
  const { data, error } = await supabase.rpc('get_ride_verification_history', {
    p_user_id: userId,
  });
  return { data: data ?? [], error: error?.message ?? null };
}
