import { Link } from 'react-router-dom';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';

export default function RideFeatureGuard({ children, landing = false, rideOperation = false }) {
  if (!isRideMateEnabled() || (!landing && import.meta.env.VITE_RIDEMATE_PUBLIC_ONLY === 'true')) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">RideMate is Currently Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">
            YatraSetu RideMate is in controlled preview and is not yet enabled for this environment.
          </p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-lg bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900"
          >
            Back to YatraSetu Travels
          </Link>
        </div>
      </div>
    );
  }
  if (rideOperation && import.meta.env.VITE_RIDEMATE_ENROLLMENT_ONLY === 'true') {
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-xl font-bold">RideMate registration is open</h1>
        <p className="my-4">Ride posting and matching are paused while verification is set up.</p>
        <Link className="underline" to="/customer/ridemate/join">Join RideMate</Link>
        <Link className="ml-4 underline" to="/customer/ridemate/verification">Check verification</Link>
      </div>
    );
  }
  return children;
}
