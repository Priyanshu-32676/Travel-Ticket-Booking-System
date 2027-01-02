import { useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { DateField, PeopleField } from '../common/PickField';
import Photo from '../look/Photo';
import RideLocationSelector from './RideLocationSelector';
import RideSearchForm from './RideSearchForm';
import { Button, Notice } from './ui';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { getDefaultFutureIST } from '../../utils/rideOffer';

const KIND = [['any', 'Any'], ['cars', 'Car'], ['bikes', 'Bike']];
const DAY = 86400000;
const part = (day, o) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(new Date(`${day}T00:00:00Z`));

// The next seven days next to each other. Another day is chosen in the calendar behind "When".
export function DayStrip({ value, onChange }) {
  const today = getDefaultFutureIST(0).date;
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${today}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10));
  return (
    <div role="group" aria-label="Day" className="v-days">
      {days.map((d, i) => (
        <button key={d} type="button" aria-pressed={d === value} onClick={() => onChange(d)} className="v-day">
          <span>{i === 0 ? 'Today' : part(d, { weekday: 'short' })}</span><b>{part(d, { day: 'numeric' })}</b><span className="sr-only">{part(d, { month: 'long' })}</span>
        </button>
      ))}
    </div>
  );
}

// The search on a phone: the way as a road with two places, then when and how many, then the vehicle. On a wider screen it is the form in one line.
// days: with the strip of days and large vehicles, for the page that is only about the search.
export default function RideConsole({ value, onChange, onSubmit, error, vehicle, onVehicle, start = false, days = false }) {
  const phone = useMedia(PHONE);
  const [next, setNext] = useState({ pickup: start && !value.pickup ? 1 : 0, destination: start && value.pickup && !value.destination ? 1 : 0 });
  const [turned, setTurned] = useState(0);
  if (!phone) return <div className="v-panel v-wide"><RideSearchForm {...{ value, onChange, onSubmit, error, vehicle, onVehicle, start }} /></div>;
  const set = (patch) => onChange({ ...value, ...patch });
  const choose = (key, other) => (place) => { set({ [key]: place }); if (place && !value[other]) setNext((n) => ({ ...n, [other]: n[other] + 1 })); };
  const kind = ['cars', 'bikes'].includes(vehicle) ? vehicle : 'any';
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className={`v-panel v-console ${days ? 'is-full' : ''}`}>
      <div className="v-way">
        <span aria-hidden="true" className="v-rail" />
        <div className="v-stop"><span aria-hidden="true" className="v-tag">From</span><RideLocationSelector bare ask={next.pickup} value={value.pickup} onChange={choose('pickup', 'destination')} placeholder="Choose where you start" ariaLabel="Pickup location" /></div>
        <div className="v-stop"><span aria-hidden="true" className="v-tag">To</span><RideLocationSelector bare ask={next.destination} value={value.destination} onChange={choose('destination', 'pickup')} placeholder="Where are you going?" ariaLabel="Destination location" kind="destination" /></div>
        <button type="button" aria-label="Swap locations" onClick={() => { setTurned((n) => n + 180); set({ pickup: value.destination, destination: value.pickup }); }} className="v-swap press"><ArrowUpDown className="h-[18px] w-[18px]" style={{ transform: `rotate(${turned}deg)` }} aria-hidden="true" /></button>
      </div>
      {days ? <DayStrip value={value.journeyDate} onChange={(journeyDate) => set({ journeyDate })} /> : null}
      <div className="v-cells">
        <DateField id="ride-when" label="When" value={value.journeyDate} onChange={(journeyDate) => set({ journeyDate })} time={value.preferredTime} onTime={(preferredTime) => set({ preferredTime })} min={getDefaultFutureIST(0).date} />
        <PeopleField id="ride-people" value={value.requiredSeats} max={vehicle === 'bikes' ? 1 : 6} onChange={(requiredSeats) => set({ requiredSeats })} />
      </div>
      <div role="group" aria-label="Vehicle" className={`v-kinds ${days ? 'is-large' : ''}`}>
        {KIND.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => onVehicle(id)} className={`v-kind is-${id}`}>
            <span aria-hidden="true" className="v-kind-art">{id === 'bikes' ? null : <Photo type="car" eager />}{id === 'cars' ? null : <Photo type="bike" eager />}</span><span>{name}</span>
          </button>
        ))}
      </div>
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      <Button type="submit" icon={Search} className="v-go">Find a ride</Button>
    </form>
  );
}
