import { BOOKING_STATUS } from '../../utils/rideFormat';

const TONES = {
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-emerald-100 text-emerald-800',
  blue: 'bg-blue-100 text-blue-800',
  red: 'bg-rose-100 text-rose-800',
  grey: 'bg-slate-100 text-slate-700',
};

export default function RideStatusBadge({ status }) {
  const s = BOOKING_STATUS[status] ?? { label: String(status || '').replaceAll('_', ' ').toLowerCase(), tone: 'grey' };
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold first-letter:uppercase ${TONES[s.tone]}`}>{s.label}</span>;
}
