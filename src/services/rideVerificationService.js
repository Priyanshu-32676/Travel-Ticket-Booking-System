import { rideRpc } from './rideRpc';

export async function reviewRideDocument(documentId, decision, rejectionReason = null) {
  return rideRpc('review_ride_document', {
    p_document_id: documentId,
    p_decision: decision,
    p_rejection_reason: rejectionReason,
  });
}

export async function reviewRideMembership(userId, decision, reason = null) {
  return rideRpc('review_ride_membership', {
    p_user_id: userId,
    p_decision: decision,
    p_reason: reason,
  });
}

export async function reviewRideVehicle(vehicleId, decision, reason = null) {
  return rideRpc('review_ride_vehicle', {
    p_vehicle_id: vehicleId,
    p_decision: decision,
    p_reason: reason,
  });
}

export async function suspendRideMember(userId, reason) {
  return rideRpc('suspend_ride_member', {
    p_user_id: userId,
    p_reason: reason,
  });
}

export async function reinstateRideMember(userId, reason = 'Reinstated') {
  return rideRpc('reinstate_ride_member', {
    p_user_id: userId,
    p_reason: reason,
  });
}

export async function reviewCollegeVerification(verificationId, decision, reason = null) {
  return rideRpc('review_college_verification', {
    p_verification_id: verificationId,
    p_decision: decision,
    p_reason: reason,
  });
}

export async function revokeCollegeVerification(verificationId, reason) {
  return rideRpc('revoke_college_verification', {
    p_verification_id: verificationId,
    p_reason: reason,
  });
}
