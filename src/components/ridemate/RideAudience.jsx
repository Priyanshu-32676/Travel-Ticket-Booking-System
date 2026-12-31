import { useEffect, useState } from 'react';
import { getRideCommunities } from '../../services/rideCommunityService';
import { useRide } from './rideContext';
import { Field } from './ui';

// The communities this person belongs to. Asks only when communities are switched on.
export function useMyCommunities() {
  const { flags } = useRide();
  const [mine, setMine] = useState([]);
  const on = Boolean(flags?.college_rides_enabled);
  useEffect(() => { if (on) getRideCommunities().then(({ data }) => setMine(data.communities.filter((c) => c.status === 'approved'))); }, [on]);
  return on ? mine : [];
}

export default function RideAudience({ communities, value, onChange, label }) {
  if (!communities.length) return null;
  return (
    <Field label={label} hint={value ? 'Only approved members of this community can see it.' : ''}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="rm-input"><option value="">All verified members</option>{communities.map((c) => <option key={c.id} value={c.id}>Only {c.name}</option>)}</select>
    </Field>
  );
}
