import { rideRpc } from './rideRpc';

// Deleting the whole account. The customer asks, a Super Admin carries it out (docs/ANDROID_APP.md, Google Play asks for both ways in).
export const getMyAccountDeletion = () => rideRpc('get_my_account_deletion');
export const requestAccountDeletion = (reason) => rideRpc('request_account_deletion', { p_reason: reason || null });
export const withdrawAccountDeletion = () => rideRpc('withdraw_account_deletion');
export const getAccountDeletions = () => rideRpc('get_account_deletions');
export const finishAccountDeletion = (id, remove, note) => rideRpc('finish_account_deletion', { p_id: id, p_delete: remove, p_note: note || null });

export const HOLDS = {
  trip: 'A trip is still ahead', payment: 'A payment is still open', refund: 'A refund is still open', ride: 'A shared ride is still open',
  case: 'A complaint or claim is still open', decision: 'A decision about the RideMate account is in force', staff: 'This is a staff account',
};
