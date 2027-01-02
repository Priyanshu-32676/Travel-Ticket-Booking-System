import { useEffect } from 'react';
import { startSharing, stopSharing, useLiveSharing } from '../../services/liveSharing';

// The sharing of one ride, for a page with a button. It goes on when the driver opens another RideMate page.
// off: live location was switched off for everybody. When the ride has ended the server refuses the next position, and that ends the sharing too.
export default function useRideSharing(rideId, off, bookingId) {
  const live = useLiveSharing();
  const mine = live.rideId === rideId;
  useEffect(() => { if (off && mine) stopSharing(); }, [off, mine]);
  return { ...live, sharing: mine && live.sharing, problem: mine || !live.rideId ? live.problem : '', start: () => startSharing(rideId, bookingId), stop: stopSharing };
}
export const SHARING_PROBLEM = {
  denied: 'Location is blocked for this site. Allow it in your browser settings, then share again.',
  signal: 'The GPS signal is weak. We keep trying.',
  offline: 'No connection. Your position is sent again when you are back online.',
};
