import { rideRpc } from './rideRpc';

// decision: approved, resubmission_required, rejected or suspended. validUntil: the end date the reviewer read on the document.
export async function reviewRideDocument(documentId, decision, reason = null, validUntil = null) {
  return rideRpc('review_ride_document', { p_document_id: documentId, p_decision: decision, p_rejection_reason: reason, p_valid_until: validUntil });
}
export const claimRideDocument = (documentId) => rideRpc('claim_ride_document', { p_document_id: documentId });
export const requestRideDocument = ({ userId, vehicleId = null, category, side = null, instructions, needsCode = false }) => rideRpc('request_ride_document', { p_user_id: userId, p_vehicle_id: vehicleId, p_category: category, p_side: side, p_instructions: instructions, p_needs_code: needsCode });
export const cancelRideDocumentRequest = (requestId, reason) => rideRpc('cancel_ride_document_request', { p_request_id: requestId, p_reason: reason });
export const resolveRidePlateConflict = (conflictId, release, note) => rideRpc('resolve_ride_registration_conflict', { p_conflict_id: conflictId, p_release: release, p_note: note });
export async function getRideReviewQueue(queue, { search = '', offset = 0 } = {}) {
  const { data, error } = await rideRpc('get_ride_review_queue', { p_queue: queue, p_search: search || null, p_offset: offset });
  return { data: data ?? [], error };
}
export const getRideReviewCounts = () => rideRpc('get_ride_review_counts');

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
