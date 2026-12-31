import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import { Button, Card, Counter, Field, Notice, PageTitle, Steps, useLoad } from '../../components/ridemate/ui';
import { VEHICLE_DOCUMENTS, getMyRideDocuments } from '../../services/rideDocumentService';
import { TWO_WHEELER_TYPES, VEHICLE_CATEGORIES, registerRideVehicle } from '../../services/rideVehicleService';
import { formatRegistrationNumber } from '../../utils/rideOffer';

const PLATE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/;

export default function RideMateAddVehiclePage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ vehicleType: 'motorcycle', manufacturer: '', model: '', registrationNumber: '', vehicleColour: '', fuelType: 'Petrol', registeredSeatingCapacity: 2 });
  const [vehicle, setVehicle] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: documents, reload } = useLoad(useCallback(() => getMyRideDocuments(), []));
  const two = TWO_WHEELER_TYPES.includes(form.vehicleType);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const plate = form.registrationNumber.toUpperCase().replace(/[^A-Z0-9]/g, '');

  function pick(c) {
    const bike = TWO_WHEELER_TYPES.includes(c.value);
    setForm((f) => ({ ...f, vehicleType: c.value, registeredSeatingCapacity: bike ? 2 : c.maxCapacity > 5 ? 7 : 5, fuelType: /electric/.test(c.value) ? 'Electric' : f.fuelType === 'Electric' ? 'Petrol' : f.fuelType }));
    setStep(2);
  }
  async function save(e) {
    e.preventDefault();
    if ([form.manufacturer, form.model, form.vehicleColour].some((v) => v.trim().length < 2)) { setError('Fill in the company, model and colour.'); return; }
    if (!PLATE.test(plate)) { setError('Check the number plate. It looks like AP39AB1234.'); return; }
    setBusy(true);
    const { data, error: failed } = await registerRideVehicle({ ...form, registrationNumber: plate });
    setBusy(false);
    if (failed) { setError(/duplicate key/i.test(failed) || /went wrong/.test(failed) ? 'This vehicle could not be saved. If the number plate is already registered, contact us.' : failed); return; }
    setError('');
    setVehicle(data.vehicle_id);
    toast.success('Vehicle saved');
    setStep(3);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle back={{ to: '/customer/ridemate/vehicles', label: 'My vehicles' }} title="Add a vehicle" />
      <Steps steps={['Type', 'Details', 'Papers']} current={step} onGo={step < 3 ? setStep : null} />
      {step === 1 ? (
        <Card title="What do you drive?" text="Private bikes, scooters and cars only.">
          {['Two-Wheeler', 'Four-Wheeler'].map((g) => (
            <div key={g} className="mb-5 last:mb-0">
              <h3 className="mb-2 text-sm font-semibold text-slate-600">{g === 'Two-Wheeler' ? 'Two-wheelers' : 'Cars'}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {VEHICLE_CATEGORIES.filter((c) => c.group === g).map((c) => (
                  <button key={c.value} type="button" aria-pressed={form.vehicleType === c.value} onClick={() => pick(c)} className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-sm font-semibold text-ink transition hover:border-ink ${form.vehicleType === c.value ? 'border-ink bg-slate-50' : 'border-slate-200 bg-white'}`}><VehicleCardArtwork type={c.value} className="h-14 w-auto" />{c.label}</button>
                ))}
              </div>
            </div>
          ))}
        </Card>
      ) : null}
      {step === 2 ? (
        <Card title="Details" text="Write them as they are on the registration certificate.">
          <form noValidate onSubmit={save} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Company"><input value={form.manufacturer} maxLength={40} onChange={set('manufacturer')} placeholder="Honda" className="rm-input" /></Field>
              <Field label="Model"><input value={form.model} maxLength={40} onChange={set('model')} placeholder="Shine" className="rm-input" /></Field>
              <Field label="Number plate"><input value={form.registrationNumber} maxLength={16} autoCapitalize="characters" autoComplete="off" onChange={set('registrationNumber')} placeholder="AP39AB1234" className="rm-input uppercase" /></Field>
              <Field label="Colour"><input value={form.vehicleColour} maxLength={30} onChange={set('vehicleColour')} placeholder="Black" className="rm-input" /></Field>
              <Field label="Fuel"><select value={form.fuelType} onChange={set('fuelType')} className="rm-input">{['Petrol', 'Diesel', 'Electric', 'CNG'].map((v) => <option key={v}>{v}</option>)}</select></Field>
            </div>
            {two ? <p className="text-sm text-slate-600">A two-wheeler can take one passenger. Both must wear a helmet.</p> : <Counter label="Seats in the vehicle" text="With the driver" name="seats" value={form.registeredSeatingCapacity} min={2} max={9} onChange={(n) => setForm((f) => ({ ...f, registeredSeatingCapacity: n }))} />}
            {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
            <div className="flex gap-3"><Button variant="secondary" onClick={() => setStep(1)}>Back</Button><Button type="submit" busy={busy} className="flex-1">Save and add papers</Button></div>
          </form>
        </Card>
      ) : null}
      {step === 3 ? (
        <Card title={`Papers for ${form.manufacturer} ${form.model}`} text={`${formatRegistrationNumber(plate)}. We check the vehicle when both required papers are here.`}>
          <div className="divide-y divide-slate-100">{VEHICLE_DOCUMENTS.map((d) => <RideDocUpload key={d.category} docCategory={d.category} documents={documents ?? []} vehicleId={vehicle} requireExpiry={d.expiry} optional={d.optional} onUploaded={reload} />)}</div>
          <Button to="/customer/ridemate/vehicles" className="mt-4 w-full" variant="dark">Done</Button>
          <p className="mt-2 text-center text-sm text-slate-600">You can also add papers later under My vehicles.</p>
        </Card>
      ) : null}
    </div>
  );
}
