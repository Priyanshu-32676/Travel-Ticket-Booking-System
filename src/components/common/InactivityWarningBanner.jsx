import { useAuth } from '../../hooks/useAuth';

export default function InactivityWarningBanner() {
  const { inactivityWarning, stayLoggedIn } = useAuth();

  if (!inactivityWarning) return null;

  return (
    <div
      role="alert"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <p className="font-medium">
        You have been inactive for 14 minutes and will be logged out in 1 minute.
      </p>
      <button
        type="button"
        onClick={stayLoggedIn}
        className="btn-primary shrink-0 px-3 py-1.5 text-xs"
      >
        Stay logged in
      </button>
    </div>
  );
}
