import { AlertCircle } from 'lucide-react';

export default function ErrorState({
  title = 'Unable to load data',
  message = 'Something went wrong. Please try again.',
  onRetry,
}) {
  return (
    <div
      className="motion-enter rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-sm text-red-800">{message}</p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="btn-secondary border-red-300 text-red-800 hover:bg-red-100"
            >
              Try again
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
