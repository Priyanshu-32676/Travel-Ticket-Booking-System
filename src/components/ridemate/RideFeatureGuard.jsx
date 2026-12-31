import { Suspense, lazy } from 'react';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';

const RideUnavailable = lazy(() => import('./RideUnavailable'));

export default function RideFeatureGuard({ children, landing = false, rideOperation = false }) {
  if (!isRideMateEnabled() || (!landing && import.meta.env.VITE_RIDEMATE_PUBLIC_ONLY === 'true')) return <Suspense fallback={null}><RideUnavailable /></Suspense>;
  if (rideOperation && import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === 'true') return <Suspense fallback={null}><RideUnavailable registrationOnly /></Suspense>;
  return children;
}
