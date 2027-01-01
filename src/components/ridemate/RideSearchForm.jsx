import { useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import RideLocationSelector from './RideLocationSelector';
import { Button, Counter, Field, Notice, PlacePair, Segments } from './ui';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { getDefaultFutureIST } from '../../utils/rideOffer';
import { formatDay } from '../../utils/rideFormat';

const KIND = [['any', 'Any'], ['cars', 'Car'], ['bikes', 'Bike']];

// From, to, when and how many. The same form is on the RideMate home, the welcome page and the search page.
// On a phone every place opens its own screen, and the next empty one opens by itself.
export default function RideSearchForm({ value, onChange, onSubmit, error, busy, submitLabel = 'Search Rides', stacked = false, vehicle, onVehicle, start = false }) {
  const phone = useMedia(PHONE);
  const [next, setNext] = useState({ pickup: start && !value.pickup ? 1 : 0, destination: start && value.pickup && !value.destination ? 1 : 0 });
  const set = (patch) => onChange({ ...value, ...patch });
  const choose = (key, other) => (place) => { set({ [key]: place }); if (place && !value[other]) setNext((n) => ({ ...n, [other]: n[other] + 1 })); };
  const swap = () => set({ pickup: value.destination, destination: value.pickup });
  const today = getDefaultFutureIST(0).date, tomorrow = getDefaultFutureIST(1440).date;
  if (phone) {
    return (
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-4">
        <PlacePair onSwap={swap}>
          <RideLocationSelector bare ask={next.pickup} value={value.pickup} onChange={choose('pickup', 'destination')} placeholder="Where from?" ariaLabel="Pickup location" />
          <RideLocationSelector bare ask={next.destination} value={value.destination} onChange={choose('destination', 'pickup')} placeholder="Where to?" ariaLabel="Destination location" kind="destination" />
        </PlacePair>
        <div className="space-y-2">
          <Segments label="Day" value={value.journeyDate === today ? 'today' : value.journeyDate === tomorrow ? 'tomorrow' : 'other'} onChange={(d) => set({ journeyDate: d === 'today' ? today : d === 'tomorrow' ? tomorrow : getDefaultFutureIST(2880).date })}
            options={[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['other', value.journeyDate !== today && value.journeyDate !== tomorrow && value.journeyDate ? formatDay(`${value.journeyDate}T12:00:00+05:30`) : 'Other day']]} />
          <div className="grid grid-cols-2 gap-2">
            <input aria-label="Date" type="date" value={value.journeyDate} min={today} onChange={(e) => set({ journeyDate: e.target.value })} className="rm-input" />
            <input aria-label="Time (IST)" type="time" value={value.preferredTime} onChange={(e) => set({ preferredTime: e.target.value })} className="rm-input" />
          </div>
        </div>
        {onVehicle ? <Segments label="Vehicle" value={['cars', 'bikes'].includes(vehicle) ? vehicle : 'any'} onChange={onVehicle} options={KIND} /> : null}
        <Counter label="Passengers" value={value.requiredSeats} max={vehicle === 'bikes' ? 1 : 6} onChange={(n) => set({ requiredSeats: n })} />
        {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
        <Button type="submit" icon={Search} busy={busy} className="w-full !min-h-[52px] !text-base">{submitLabel}</Button>
      </form>
    );
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-4">
      <div className={`grid items-start gap-3 ${stacked ? '' : 'lg:grid-cols-[1fr_auto_1fr]'}`}>
        <RideLocationSelector value={value.pickup} onChange={(pickup) => set({ pickup })} placeholder="Where from?" ariaLabel="Pickup location" />
        <button type="button" aria-label="Swap locations" onClick={swap} className={`grid h-11 w-11 place-items-center rounded-full border border-slate-300 bg-white text-ink hover:border-ink max-lg:-my-2 max-lg:ml-auto ${stacked ? '-my-2 ml-auto' : 'lg:mt-0.5 lg:rotate-90'}`}><ArrowUpDown className="h-4 w-4" aria-hidden="true" /></button>
        <RideLocationSelector value={value.destination} onChange={(destination) => set({ destination })} placeholder="Where to?" ariaLabel="Destination location" kind="destination" />
      </div>
      <div className={`grid grid-cols-2 items-end gap-3 ${stacked ? '' : 'lg:grid-cols-[1fr_1fr_1fr_auto]'}`}>
        <Field label="Date"><input type="date" value={value.journeyDate} min={today} onChange={(e) => set({ journeyDate: e.target.value })} className="rm-input" /></Field>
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
