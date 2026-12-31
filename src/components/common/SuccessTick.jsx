// Draws itself once. Show it only for something the server has confirmed.
export default function SuccessTick({ className = 'h-20 w-20' }) {
  return (
    <svg className={`success-tick ${className}`} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="#dcfce7" />
      <circle className="tick-ring" cx="40" cy="40" r="36" stroke="#15803d" strokeWidth="4" pathLength="1" />
      <path className="tick-mark" d="M25 41.5 35.5 52 56 30" stroke="#15803d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
    </svg>
  );
}
