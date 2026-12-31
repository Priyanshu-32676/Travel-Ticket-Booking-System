import { DECLARATIONS, POLICY_VERSION } from '../content/ridemate/version';
import { rideRpc } from './rideRpc';

// Records what the person has just confirmed, then does the step it was for. Call it only after every point was ticked.
// subject: the ride, or for a payment the booking. The database refuses the step without a fresh record.
export async function withAcceptance(context, subject, step) {
  const { error } = await rideRpc('accept_ride_policies', { p_context: context, p_version: POLICY_VERSION, p_declarations: DECLARATIONS[context], p_subject_id: subject ?? null });
  return error ? { data: null, error } : step();
}
export const getMyAccountActions = async () => { const { data, error } = await rideRpc('get_my_ride_account_actions'); return { data: data ?? [], error }; };
export const submitRideAppeal = (actionId, details) => rideRpc('submit_ride_appeal', { p_action_id: actionId, p_details: details });
export const submitFraudClaim = ({ reportId, paise, statement, police }) => rideRpc('submit_ride_fraud_claim', { p_report_id: reportId, p_claimed_paise: paise, p_statement: statement, p_police_reference: police || null });

// Reviewers only. The database checks the reviewer list on every call.
const list = async (name, args) => { const { data, error } = await rideRpc(name, args); return { data: data ?? [], error }; };
export const getRideCompliance = () => rideRpc('get_ride_compliance');
export const setRideComplianceItem = (key, documented, reference, note) => rideRpc('set_ride_compliance_item', { p_key: key, p_documented: documented, p_reference: reference || null, p_note: note });
export const takeAccountAction = ({ userId, action, reason, evidence, days, vehicleId, reportId }) => rideRpc('take_ride_account_action', { p_user_id: userId, p_action: action, p_reason: reason, p_evidence: evidence, p_days: days || null, p_vehicle_id: vehicleId || null, p_report_id: reportId || null });
export const liftAccountAction = (id, reason) => rideRpc('lift_ride_account_action', { p_action_id: id, p_reason: reason });
export const getAccountActions = (userId = null, offset = 0) => list('get_ride_account_actions', { p_user_id: userId, p_offset: offset });
export const decideAppeal = (id, accept, note) => rideRpc('decide_ride_appeal', { p_appeal_id: id, p_accept: accept, p_note: note });
export const getPolicyAcceptances = (userId) => list('get_ride_policy_acceptances', { p_user_id: userId });
export const getInsuranceStatus = (userId) => list('get_ride_admin_insurance', { p_user_id: userId });
export const confirmInsurance = (documentId, confirmed, passengers, source) => rideRpc('confirm_ride_insurance', { p_document_id: documentId, p_confirmed: confirmed, p_passengers: passengers, p_source: source });
export const getFraudClaims = (status = '', offset = 0) => list('get_ride_fraud_claims', { p_status: status || null, p_offset: offset });
export const decideFraudClaim = ({ id, approve, verified, recovered, approved, code, reason }) => rideRpc('decide_ride_fraud_claim', { p_claim_id: id, p_approve: approve, p_verified_paise: verified, p_recovered_paise: recovered, p_approved_paise: approved, p_reason_code: code || null, p_reason: reason });
export const setFraudMaximum = (amountRupees, note) => rideRpc('set_ride_fraud_maximum', { p_paise: Math.round(amountRupees * 100), p_note: note });
export const markFraudClaimPaid = (id, reference) => rideRpc('mark_ride_fraud_claim_paid', { p_claim_id: id, p_payment_reference: reference });
