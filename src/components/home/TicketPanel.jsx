import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DateField, PeopleField } from '../common/PickField';
import { PlacePair } from '../ridemate/ui';
import CityField from '../booking/CityField';
import { PLACES } from '../../utils/places';
import { getTodayIST } from '../../utils/istDate';

// The first questions of a ticket request on the home page. The booking form goes on with the answers.
export default function TicketPanel({ service }) {
  const navigate = useNavigate();
  const today = getTodayIST();
  const [form, setForm] = useState({ origin: '', destination: '', travelDate: today, passengers: 1 });
  const [errors, setErrors] = useState({});
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setErrors({}); };
  function submit(e) {
    e.preventDefault();
    const origin = form.origin.trim(), destination = form.destination.trim();
    const wrong = {
      ...(origin ? null : { origin: 'Where do you start?' }),
      ...(!destination ? { destination: 'Where do you want to go?' } : destination.toLowerCase() === origin.toLowerCase() ? { destination: 'Choose a different place.' } : null),
      ...(form.travelDate < today ? { travelDate: 'This day is over.' } : null),
    };
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    navigate('/customer/bookings/new', { state: { serviceType: service, bookingType: 'normal', origin, destination, travelDate: form.travelDate, passengers: form.passengers } });
  }
  return (
    <form noValidate onSubmit={submit} className="step-in space-y-3">
      <datalist id="places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
      <PlacePair label="Swap from and to" onSwap={() => set({ origin: form.destination, destination: form.origin })}>
        <CityField id="home-origin" kind="from" label="From" hint={service === 'flight' ? 'City or airport' : 'City or station'} value={form.origin} error={errors.origin} onChange={(v) => set({ origin: v })} />
        <CityField id="home-destination" kind="to" label="To" hint={service === 'flight' ? 'City or airport' : 'City or station'} value={form.destination} error={errors.destination} onChange={(v) => set({ destination: v })} />
      </PlacePair>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <DateField id="home-date" label="Journey date" title="When do you travel?" value={form.travelDate} min={today} error={errors.travelDate} onChange={(d) => set({ travelDate: d })} />
        <PeopleField id="home-people" value={form.passengers} max={9} onChange={(n) => set({ passengers: n })} />
        <button type="submit" className="btn-primary min-h-[52px] max-sm:col-span-2 sm:px-10">Continue</button>
      </div>
      <p className="text-sm text-slate-600">You send a request. We check the seats and the fare, and you pay only after you accept our price.</p>
    </form>
  );
}
