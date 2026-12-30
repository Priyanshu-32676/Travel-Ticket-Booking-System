import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { registerRideVehicle, TWO_WHEELER_TYPES, VEHICLE_CATEGORIES } from '../../services/rideVehicleService';

export default function RideMateAddVehiclePage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [vehicleType, setVehicleType] = useState('motorcycle');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [colour, setColour] = useState('Black');
  const [fuelType, setFuelType] = useState('Petrol');
  const [capacity, setCapacity] = useState(2);
  const [createdVehicleId, setCreatedVehicleId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isTwoWheeler = TWO_WHEELER_TYPES.includes(vehicleType);

  async function handleCreateVehicle(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const { data, error: regErr } = await registerRideVehicle({
      vehicleType,
      manufacturer,
      model,
      registrationNumber: regNumber,
      vehicleColour: colour,
      fuelType,
      registeredSeatingCapacity: isTwoWheeler ? Math.min(2, Number(capacity)) : Number(capacity),
    });
    setSubmitting(false);
    if (regErr) {
      setError(regErr);
      return;
    }
    setCreatedVehicleId(data?.vehicle_id ?? null);
    toast.success('Vehicle saved! Now upload RC & Insurance.');
    setStep(3);
  }

  return (
    <RideMateLayout>
      <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-[#101828]">Register a Vehicle</h1>
        <p className="mt-1 text-xs text-[#667085]">You can choose how many available seats to offer when publishing each ride.</p>

        <div className="my-5 flex justify-between border-b border-slate-200 pb-3 text-xs font-bold">
          {['01 Select Vehicle', '02 Vehicle Details', '03 Upload Documents', '04 Review'].map((lbl, idx) => (
            <span key={lbl} className={step === idx + 1 ? 'text-action-700' : step > idx + 1 ? 'text-[#12B76A]' : 'text-[#667085]'}>{lbl}</span>
          ))}
        </div>

        {step === 1 ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {VEHICLE_CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => { setVehicleType(c.value); setCapacity(TWO_WHEELER_TYPES.includes(c.value) ? 2 : 5); }}
                  className={`rounded-xl border-2 p-3 text-left transition ${vehicleType === c.value ? 'border-action-700 bg-orange-50/40' : 'border-slate-200'}`}
                >
                  <div className="text-xs font-semibold text-[#667085]">{c.group}</div>
                  <div className="text-sm font-bold text-[#101828]">{c.label}</div>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setStep(2)} className="w-full rounded-xl bg-action-700 py-3 text-sm font-bold text-white hover:bg-action-800">
              Continue to Details
            </button>
          </div>
        ) : null}

        {step === 2 ? (
          <form onSubmit={handleCreateVehicle} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <input type="text" required value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer (e.g. Honda)" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
              <input type="text" required value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model (e.g. Shine)" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input type="text" required value={regNumber} onChange={(e) => setRegNumber(e.target.value)} placeholder="Registration (AP39AB1234)" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase" />
              <input type="text" required value={colour} onChange={(e) => setColour(e.target.value)} placeholder="Colour" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select value={fuelType} onChange={(e) => setFuelType(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                <option value="Petrol">Petrol</option>
                <option value="Diesel">Diesel</option>
                <option value="Electric">Electric</option>
                <option value="CNG">CNG</option>
              </select>
              <input type="number" min={isTwoWheeler ? 1 : 2} max={isTwoWheeler ? 2 : 9} required value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
            </div>
            {error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
            <div className="flex gap-3">
              <button type="button" onClick={() => setStep(1)} className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold">Back</button>
              <button type="submit" disabled={submitting} className="flex-1 rounded-xl bg-action-700 py-3 text-sm font-bold text-white disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save & Upload Docs'}
              </button>
            </div>
          </form>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <RideDocUpload docCategory="rc" label="Registration Certificate (RC)" vehicleId={createdVehicleId} />
            <RideDocUpload docCategory="insurance" label="Vehicle Insurance" vehicleId={createdVehicleId} requireExpiry />
            <button type="button" onClick={() => setStep(4)} className="w-full rounded-xl bg-ink py-3 text-sm font-bold text-white">
              Continue to Review
            </button>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#F7F9FC] p-4 text-sm">
              <p><strong>Vehicle:</strong> {manufacturer} {model} ({vehicleType})</p>
              <p><strong>Registration:</strong> {regNumber.toUpperCase()}</p>
              <p><strong>Capacity:</strong> {capacity} seats (incl. driver)</p>
            </div>
            <button type="button" onClick={() => navigate('/customer/ridemate/vehicles')} className="w-full rounded-xl bg-action-700 py-3 text-sm font-bold text-white">
              Submit for Verification
            </button>
          </div>
        ) : null}
      </div>
    </RideMateLayout>
  );
}
