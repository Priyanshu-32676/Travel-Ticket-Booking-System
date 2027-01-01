import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideVehicleFields, { cleanPlate, vehicleProblem } from '../../components/ridemate/RideVehicleFields';
import { BackButton, Button, Card, CheckList, Notice, PageTitle, Skeleton, Steps, everyPoint, useLoad } from '../../components/ridemate/ui';
import { consentPoints } from '../../content/ridemate/consent';
import { getMyRideVerification } from '../../services/rideMemberService';
import { TWO_WHEELER_TYPES, VEHICLE_CATEGORIES, registerRideVehicle } from '../../services/rideVehicleService';
import { formatRegistrationNumber } from '../../utils/rideOffer';

const POINTS = consentPoints('vehicle');

export default function RideMateAddVehiclePage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ vehicleType: 'motorcycle', manufacturer: '', model: '', registrationNumber: '', vehicleColour: '', fuelType: 'Petrol', registeredSeatingCapacity: 2, manufacturingYear: '', mileage: '', hasAc: false, bootSpace: 'none' });
  const [vehicle, setVehicle] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState('');
  const [ticked, setTicked] = useState([]);
  const { data: v, reload } = useLoad(useCallback(() => getMyRideVerification(), []));
  const plate = cleanPlate(form.registrationNumber);
  const saved = v?.vehicles?.find((x) => x.id === vehicle);

  function pick(c) {
    const bike = TWO_WHEELER_TYPES.includes(c.value);
    setForm((f) => ({ ...f, vehicleType: c.value, registeredSeatingCapacity: bike ? 2 : c.maxCapacity > 5 ? 7 : 5, fuelType: /electric/.test(c.value) ? 'Electric' : f.fuelType === 'Electric' ? 'Petrol' : f.fuelType }));
    setStep(2);
  }
  async function save(e) {
    e.preventDefault();
    const wrong = vehicleProblem(form) || (everyPoint(POINTS, ticked) ? '' : 'Please read and confirm every point.');
    if (wrong) { setError(wrong); return; }
    setBusy(true);
    const { data, error: failed } = await registerRideVehicle({ ...form, registrationNumber: plate });
    setBusy(false);
    if (failed) { setError(failed); return; }
    setError('');
    if (data.conflict) { setConflict(data.message); return; }
    setVehicle(data.vehicle_id);
    reload();
    toast.success('Vehicle saved');
    setStep(3);
  }

  return (
    <div className="form-page mx-auto w-full max-w-3xl">
      <PageTitle back={{ to: '/customer/ridemate/vehicles', label: 'My vehicles' }} title="Add a vehicle" />
      <Steps steps={['Type', 'Details', 'Papers and photos']} current={step} onGo={step < 3 ? setStep : null} />
      {step === 1 ? (
        <Card className="step-in" title="What do you drive?" text="Private bikes, scooters and cars only.">
          {['Two-Wheeler', 'Four-Wheeler'].map((g) => (
            <div key={g} className="mb-5 last:mb-0">
              <h3 className="mb-2 text-sm font-semibold text-slate-600">{g === 'Two-Wheeler' ? 'Two-wheelers' : 'Cars'}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {VEHICLE_CATEGORIES.filter((c) => c.group === g).map((c) => (
                  <button key={c.value} type="button" aria-pressed={form.vehicleType === c.value} onClick={() => pick(c)} className={`press flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-sm font-bold text-ink transition hover:border-ink ${form.vehicleType === c.value ? 'border-ink bg-slate-50' : 'border-slate-200 bg-white'}`}><VehicleCardArtwork type={c.value} className="h-14 w-auto" />{c.label}</button>
                ))}
              </div>
            </div>
          ))}
        </Card>
      ) : null}
      {step === 2 ? (
        <Card className="step-in" title="Details" text="Write them as they are on the registration certificate.">
          <form noValidate onSubmit={save} className="space-y-4">
            <RideVehicleFields form={form} setForm={setForm} />
            <CheckList points={POINTS} ticked={ticked} onChange={setTicked} />
            {conflict ? <Notice tone="amber" role="alert" title="This number plate is already in use">{conflict}</Notice> : null}
            {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
            <div className="flex gap-3"><BackButton onClick={() => setStep(1)} /><Button type="submit" busy={busy} className="flex-1">Save and continue</Button></div>
          </form>
        </Card>
      ) : null}
      {step === 3 ? (
        <Card className="step-in" title={`Papers and photos of ${form.manufacturer} ${form.model}`} text={`${formatRegistrationNumber(plate)}. We check the vehicle when everything required is here.`}>
          {saved ? <div className="divide-y divide-slate-100">{saved.checks.filter((c) => c.item !== 'details').map((c) => <RideDocUpload key={c.item} check={c} vehicleId={vehicle} onUploaded={reload} />)}</div> : <Skeleton n={3} className="h-16" />}
          <Button to="/customer/ridemate/vehicles" className="mt-4 w-full" variant="dark">Done</Button>
          <p className="mt-2 text-center text-sm text-slate-600">You can also do this later under My vehicles.</p>
        </Card>
      ) : null}
    </div>
  );
}
