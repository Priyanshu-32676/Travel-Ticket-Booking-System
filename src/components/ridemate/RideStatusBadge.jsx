import { BOOKING_STATUS, RIDE_STATUS } from '../../utils/rideFormat';
import { Badge } from './ui';

export default function RideStatusBadge({ status }) {
  const text = String(status || '').replaceAll('_', ' ').toLowerCase();
  const s = BOOKING_STATUS[status] ?? RIDE_STATUS[status] ?? { label: text.charAt(0).toUpperCase() + text.slice(1), tone: 'grey' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
