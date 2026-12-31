import { useState } from 'react';
import { MapPin, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { getRideCommunities, joinRideCommunity, leaveRideCommunity } from '../../services/rideCommunityService';
import { Badge, Button, Card, Failed, Skeleton, ask, useLoad } from './ui';

export const COMMUNITY_KINDS = { college: 'College', university: 'University', workplace: 'Workplace', other: 'Community' };
const STATE = { pending: ['amber', 'We are checking'], approved: ['green', 'Member'], rejected: ['red', 'Not approved'], expired: ['amber', 'Ended, ask again'], revoked: ['red', 'Removed'] };
const mayAsk = (s) => !['pending', 'approved'].includes(s);

// Rides only for people of the same college or workplace. The database decides who sees which ride.
export default function RideCommunities() {
  const { loading, data, error, reload } = useLoad(getRideCommunities);
  const [busy, setBusy] = useState('');
  async function change(c, run, done) {
    setBusy(c.id);
    const { error: failed } = await run(c.id);
    setBusy('');
    if (failed) toast.error(failed); else toast.success(done);
    reload();
  }
  async function leave(c) {
    if (await ask({ title: `Leave ${c.name}?`, text: 'You no longer see rides that are only for its members. Bookings you already have stay.', confirm: 'Leave', cancel: 'Stay', danger: true })) change(c, leaveRideCommunity, 'You left the community');
  }
  return (
    <Card title="Communities" text="Rides only for people of your college or workplace." id="communities" className="scroll-mt-20">
      {loading ? <Skeleton n={1} className="h-14" /> : error ? <Failed message={error} onRetry={reload} /> : !data.enabled ? (
        <p className="flex gap-3 text-sm text-slate-700"><Users className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />Not open yet. We first agree the rules with each college or workplace. No college is a partner today.</p>
      ) : data.communities.length ? (
        <ul className="divide-y divide-slate-100">
          {data.communities.map((c) => (
            <li key={c.id} className="py-3 text-sm first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{c.name}</span><span className="text-slate-600">{COMMUNITY_KINDS[c.kind]}, {c.city}</span></span>
                {STATE[c.status] ? <Badge tone={STATE[c.status][0]}>{STATE[c.status][1]}</Badge> : null}
                {mayAsk(c.status) ? <Button small variant="secondary" busy={busy === c.id} onClick={() => change(c, joinRideCommunity, 'Sent. We check it and tell you here.')}>Ask to join</Button> : <Button small variant="quiet" busy={busy === c.id} onClick={() => leave(c)}>{c.status === 'pending' ? 'Withdraw' : 'Leave'}</Button>}
              </div>
              {mayAsk(c.status) && c.reason ? <p className="mt-1 text-rose-700">{c.reason}</p> : null}
              {c.places.length ? <p className="mt-2 flex gap-1.5 text-slate-700"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />Meeting points: {c.places.map((p) => p.name).join(', ')}</p> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">No community has been set up yet.</p>}
    </Card>
  );
}
