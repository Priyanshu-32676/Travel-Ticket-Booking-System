import { useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { DateField, PeopleField } from '../common/PickField';
import RideLocationSelector from './RideLocationSelector';
import { Button, Notice, PlacePair, Segments } from './ui';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { getDefaultFutureIST } from '../../utils/rideOffer';

const KIND = [['any', 'Any'], ['cars', 'Car'], ['bikes', 'Bike']];

// From, to, when and how many. The same form is on the RideMate home, the welcome page and the search page.
// Every place opens its own screen on a phone, and the next empty one opens by itself. second: another button below the first one.
export default function RideSearchForm({ value, onChange, onSubmit, error, busy, submitLabel = 'Find a ride', stacked = false, vehicle, onVehicle, start = false, second }) {
  const phone = useMedia(PHONE);
  const [next, setNext] = useState({ pickup: start && !value.pickup ? 1 : 0, destination: start && value.pickup && !value.destination ? 1 : 0 });
  const set = (patch) => onChange({ ...value, ...patch });
  const choose = (key, other) => (place) => { set({ [key]: place }); if (phone && place && !value[other]) setNext((n) => ({ ...n, [other]: n[other] + 1 })); };
  const swap = () => set({ pickup: value.destination, destination: value.pickup });
  const wide = !stacked && !phone;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-3">
      {phone ? (
        <PlacePair onSwap={swap}>
          <RideLocationSelector bare ask={next.pickup} value={value.pickup} onChange={choose('pickup', 'destination')} placeholder="Where from?" ariaLabel="Pickup location" />
          <RideLocationSelector bare ask={next.destination} value={value.destination} onChange={choose('destination', 'pickup')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
        </PlacePair>
      ) : (
        <div className={`grid items-start gap-x-3 gap-y-1 ${stacked ? '' : 'lg:grid-cols-[1fr_auto_1fr]'}`}>
          <RideLocationSelector value={value.pickup} onChange={choose('pickup')} placeholder="Where from?" ariaLabel="Pickup location" />
          <button type="button" aria-label="Swap locations" onClick={swap} className={`press grid h-11 w-11 place-items-center rounded-full border border-slate-300 bg-white text-ink hover:border-ink max-lg:-my-2 max-lg:ml-auto ${stacked ? '-my-2 ml-auto' : 'lg:mt-0.5 lg:rotate-90'}`}><ArrowUpDown className="h-4 w-4" aria-hidden="true" /></button>
          <RideLocationSelector value={value.destination} onChange={choose('destination')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" />
        </div>
      )}
      {onVehicle ? <Segments label="Vehicle" value={['cars', 'bikes'].includes(vehicle) ? vehicle : 'any'} onChange={onVehicle} options={KIND} /> : null}
      <div className={`grid gap-3 ${wide ? 'sm:grid-cols-[1fr_1fr_auto]' : 'grid-cols-2'}`}>
        <DateField id="ride-when" label="When" value={value.journeyDate} onChange={(journeyDate) => set({ journeyDate })} time={value.preferredTime} onTime={(preferredTime) => set({ preferredTime })} min={getDefaultFutureIST(0).date} />
        <PeopleField id="ride-people" value={value.requiredSeats} max={vehicle === 'bikes' ? 1 : 6} onChange={(requiredSeats) => set({ requiredSeats })} />
        {wide ? <Button type="submit" icon={Search} busy={busy} className="!min-h-[56px] !px-8">{submitLabel}</Button> : null}
      </div>
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      {wide ? second : <div className={second ? 'grid grid-cols-[1.35fr_1fr] gap-3' : ''}><Button type="submit" icon={Search} busy={busy} className="w-full !min-h-[52px] !px-3 !text-base">{submitLabel}</Button>{second}</div>}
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
