// The shape of what is coming, not a turning wheel. It shows only when the answer takes longer than a blink.
export default function LoadingState({ label = 'Loading...', rows = 3 }) {
  return (
    <div role="status" aria-live="polite" className="loading-late space-y-3 py-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="card-surface flex items-center gap-4 p-5">
          <span className="skeleton h-11 w-11 shrink-0 rounded-xl" />
          <span className="min-w-0 flex-1 space-y-2.5">
            <span className="skeleton block h-4 w-2/5 rounded" />
            <span className="skeleton block h-3 w-4/5 rounded" />
          </span>
        </div>
      ))}
    </div>
  );
}
