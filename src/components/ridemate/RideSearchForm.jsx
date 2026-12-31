import { ArrowUpDown, Search } from 'lucide-react';
import RideLocationSelector from './RideLocationSelector';
import { Button, Field, Notice } from './ui';
import { getDefaultFutureIST } from '../../utils/rideOffer';

// From, to, when and how many. The same form is on the RideMate home, the welcome page and the search page.
export default function RideSearchForm({ value, onChange, onSubmit, error, busy, submitLabel = 'Search Rides', stacked = false }) {
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-4">
      <div className={`grid items-start gap-3 ${stacked ? '' : 'lg:grid-cols-[1fr_auto_1fr]'}`}>
        <RideLocationSelector value={value.pickup} onChange={(pickup) => set({ pickup })} placeholder="Where from?" ariaLabel="Pickup location" />
        <button type="button" aria-label="Swap locations" onClick={() => set({ pickup: value.destination, destination: value.pickup })} className={`grid h-11 w-11 place-items-center rounded-full border border-slate-300 bg-white text-ink hover:border-ink max-lg:-my-2 max-lg:ml-auto ${stacked ? '-my-2 ml-auto' : 'lg:mt-0.5 lg:rotate-90'}`}><ArrowUpDown className="h-4 w-4" aria-hidden="true" /></button>
        <RideLocationSelector value={value.destination} onChange={(destination) => set({ destination })} placeholder="Where to?" ariaLabel="Destination location" kind="destination" />
      </div>
      <div className={`grid grid-cols-2 items-end gap-3 ${stacked ? '' : 'lg:grid-cols-[1fr_1fr_1fr_auto]'}`}>
        <Field label="Date"><input type="date" value={value.journeyDate} min={getDefaultFutureIST(0).date} onChange={(e) => set({ journeyDate: e.target.value })} className="rm-input" /></Field>
        <Field label="Time (IST)"><input type="time" value={value.preferredTime} onChange={(e) => set({ preferredTime: e.target.value })} className="rm-input" /></Field>
        <Field label="Passengers" className={stacked ? 'col-span-2' : 'max-lg:col-span-2'}><select value={value.requiredSeats} onChange={(e) => set({ requiredSeats: Number(e.target.value) })} className="rm-input">{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} {n > 1 ? 'passengers' : 'passenger'}</option>)}</select></Field>
        <Button type="submit" icon={Search} busy={busy} className={`min-h-[48px] ${stacked ? 'col-span-2' : 'max-lg:col-span-2'}`}>{submitLabel}</Button>
      </div>
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
    </form>
  );
}
export function searchProblem(s) {
  if (!s.pickup?.latitude || !s.destination?.latitude) return 'Please select both pickup and destination locations.';
  if (Math.abs(s.pickup.latitude - s.destination.latitude) < 1e-5 && Math.abs(s.pickup.longitude - s.destination.longitude) < 1e-5) return 'Pickup and destination cannot be identical.';
  if (!s.journeyDate || !s.preferredTime) return 'Choose a date and a time.';
  if (s.journeyDate < getDefaultFutureIST(0).date) return 'Journey date cannot be in the past.';
  return '';
}
