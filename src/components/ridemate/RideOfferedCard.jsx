import { useState } from 'react';
import { Armchair, CalendarClock, ChevronDown, Copy, Pencil, Repeat, UserSearch } from 'lucide-react';
import toast from 'react-hot-toast';
import RideMatchingRequests from './RideMatchingRequests';
import RideStatusBadge from './RideStatusBadge';
import { Badge, Button, RouteLine, Sheet, ask } from './ui';
import { consentPoints } from '../../content/ridemate/consent';
import { cancelRide, cancelRideSeries, changeRideTime, publishRide, repeatRide } from '../../services/rideService';
import { REPEAT_OPTIONS, formatClock, formatDay, formatRideTime, istInput, repeatDates } from '../../utils/rideFormat';

const OFFER = '/customer/ridemate/offer';
export default function RideOfferedCard({ ride: r, onChange }) {
  const [repeating, setRepeating] = useState(false);
  const [matching, setMatching] = useState(false);
  const [busy, setBusy] = useState(false);
  const published = r.status === 'PUBLISHED';
  const [upcoming] = useState(() => new Date(r.departure_at) > Date.now());

  async function act(run, done) {
    setBusy(true);
    const { data, error } = await run();
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success(done(data));
    onChange?.();
  }
  async function cancel() {
    if (r.status === 'DRAFT') { if (await ask({ title: 'Delete this draft?', confirm: 'Delete draft', danger: true })) act(() => cancelRide(r.id, 'Draft deleted'), () => 'Draft deleted'); return; }
    const reason = await ask({ title: 'Cancel this ride?', text: 'Every passenger is told at once and sees your reason.', input: { label: 'Why are you cancelling?', min: 3 }, confirm: 'Cancel ride', cancel: 'Keep it', danger: true });
    if (reason) act(() => cancelRide(r.id, reason), () => 'Ride cancelled');
  }
  async function cancelSeries() {
    const reason = await ask({ title: 'Cancel all repeats?', text: 'This cancels every future ride in this series. Passengers see your reason.', input: { label: 'Why are you cancelling?', min: 3 }, confirm: 'Cancel all rides', cancel: 'Keep them', danger: true });
    if (reason) act(() => cancelRideSeries(r.id, reason), (d) => `${d.cancelled} rides cancelled`);
  }
  async function move() {
    const time = await ask({ title: 'Change the time', text: 'Once someone has asked for a seat you can move it by up to 30 minutes in total. They are told at once.', input: { label: 'New time (IST)', type: 'datetime-local', value: istInput(r.departure_at) }, confirm: 'Save' });
    if (time) act(() => changeRideTime(r.id, new Date(`${time}:00+05:30`).toISOString()), (d) => (d?.told ? `Time changed. ${d.told} passenger${d.told === 1 ? ' was' : 's were'} told.` : 'Time changed'));
  }
  async function publish() {
    if (await ask({ title: 'Publish this ride?', text: 'Passengers on your route can see it at once.', points: consentPoints('publish'), confirm: 'Publish' })) act(() => publishRide(r.id), () => 'Ride published');
  }
  async function repeat(pattern) {
    setRepeating(false);
    if (await ask({ title: 'Publish these rides?', text: 'You can offer at most 14 rides in any 7 days.', points: consentPoints('publish'), confirm: 'Publish rides' })) act(() => repeatRide(r.id, repeatDates(r.departure_at, pattern)), (d) => `${d.created} rides published`);
  }

  return (
    <article className="v-offered rm-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3"><p><span className="v-over">{formatDay(r.departure_at)}</span> <span className="v-offered-time">{formatClock(r.departure_at)}</span></p><span className="flex flex-wrap justify-end gap-2">{r.series_id ? <Badge icon={Repeat}>Repeats</Badge> : null}<RideStatusBadge status={r.status} /></span></div>
      <RouteLine from={r.pickup_name} to={r.destination_name} />
      {r.status === 'DRAFT' ? null : <span aria-hidden="true" className="v-seats">{Array.from({ length: Math.min(r.seats_offered, 8) }, (_, i) => <span key={i} className={i < r.reserved_seats ? 'is-taken' : ''}><Armchair className="h-4 w-4" /></span>)}</span>}
      <p className="mt-3 text-sm text-slate-700">{r.status === 'DRAFT' ? 'Passengers cannot see a draft.' : <>Up to <strong className="text-ink">{r.reserved_seats} of {r.seats_offered}</strong> seats taken</>} &middot; {r.ride_reference}</p>
      {onChange ? null : <div className="mt-3 border-t border-slate-100 pt-3"><Button small variant="secondary" icon={Copy} to={OFFER} state={{ rideId: r.id, copy: true }}>Offer again</Button></div>}
      {onChange && ['DRAFT', 'PUBLISHED', 'FULL'].includes(r.status) ? (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {r.status === 'DRAFT' && upcoming ? <Button small busy={busy} onClick={publish}>Publish</Button> : null}
          {r.status === 'DRAFT' ? <Button small variant={upcoming ? 'secondary' : 'primary'} icon={Pencil} to={OFFER} state={{ rideId: r.id }}>{upcoming ? 'Edit' : 'Choose a new time'}</Button> : null}
          {published ? <Button small icon={UserSearch} onClick={() => setMatching(true)}>Find passengers</Button> : null}
          {published ? <Button small variant="secondary" icon={Pencil} to={OFFER} state={{ rideId: r.id }}>Edit</Button> : null}
          <details className="rm-more"><summary className="rm-btn rm-btn-small rm-btn-quiet">More<ChevronDown className="h-4 w-4" aria-hidden="true" /></summary><div className="mt-2 flex flex-wrap gap-2">
          {published ? <Button small variant="secondary" icon={CalendarClock} disabled={busy} onClick={move}>Change time</Button> : null}
          {published ? <Button small variant="secondary" icon={Repeat} disabled={busy} onClick={() => setRepeating(true)}>Repeat</Button> : null}
          {published ? <Button small variant="quiet" icon={Copy} to={OFFER} state={{ rideId: r.id, copy: true }}>Copy</Button> : null}
          <Button small variant="quiet" className="!text-rose-700" disabled={busy} onClick={cancel}>{r.status === 'DRAFT' ? 'Delete draft' : 'Cancel ride'}</Button>
          {published && r.series_id ? <Button small variant="quiet" className="!text-rose-700" disabled={busy} onClick={cancelSeries}>Cancel all repeats</Button> : null}
          </div></details>
        </div>
      ) : null}
      <Sheet open={matching} title="Passengers going your way" onClose={() => setMatching(false)}><RideMatchingRequests ride={r} /></Sheet>
      <Sheet open={repeating} title="Repeat this ride" onClose={() => setRepeating(false)}>
        <p className="text-sm text-slate-700">The same route, seats and time are published again. Each ride can be changed or cancelled on its own.</p>
        <ul className="mt-4 space-y-3">
          {Object.entries(REPEAT_OPTIONS).map(([v, label]) => {
            const dates = repeatDates(r.departure_at, v);
            return <li key={v}><button type="button" onClick={() => repeat(v)} className="w-full rounded-2xl border border-slate-200 p-4 text-left hover:border-ink"><span className="block font-semibold text-ink">{label}</span><span className="text-sm text-slate-600">{dates.length} rides, {formatRideTime(dates[0])} to {formatRideTime(dates.at(-1))}</span></button></li>;
          })}
        </ul>
      </Sheet>
    </article>
  );
}
