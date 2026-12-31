import { CheckRow, Counter, Field } from './ui';
import { TWO_WHEELER_TYPES, mileageUnit } from '../../services/rideVehicleService';
import { istDate } from '../../utils/rideFormat';

const STANDARD = /^[A-Z]{2}(\d{1,2}[A-Z]{0,3}\d{4}|VA[A-Z]{2}\d{4})$/;
const OTHER = /^(\d{2}BH\d{4}[A-Z]{1,2}|T\d{4}[A-Z]{2}\d{4}[A-Z]{0,2})$/;
export const cleanPlate = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const thisYear = () => Number(istDate().slice(0, 4));

export function vehicleProblem(f) {
  if (f.manufacturer.trim().length < 2 || !f.model.trim() || f.vehicleColour.trim().length < 3) return 'Fill in the company, model and colour.';
  const plate = cleanPlate(f.registrationNumber);
  if (!STANDARD.test(plate) && !OTHER.test(plate)) return 'Check the number plate. It looks like AP39AB1234 or 22BH1234AA.';
  if (!(Number(f.manufacturingYear) >= 1980 && Number(f.manufacturingYear) <= thisYear())) return 'Enter the year the vehicle was made.';
  if (!(Number(f.mileage) > 0)) return 'Enter the mileage of the vehicle.';
  return '';
}

export default function RideVehicleFields({ form, setForm }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const two = TWO_WHEELER_TYPES.includes(form.vehicleType);
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Company"><input value={form.manufacturer} maxLength={40} onChange={set('manufacturer')} placeholder="Honda" className="rm-input" /></Field>
        <Field label="Model"><input value={form.model} maxLength={40} onChange={set('model')} placeholder="Shine" className="rm-input" /></Field>
        <Field label="Number plate"><input value={form.registrationNumber} maxLength={16} autoCapitalize="characters" autoComplete="off" onChange={set('registrationNumber')} placeholder="AP39AB1234" className="rm-input uppercase" /></Field>
        <Field label="Year made"><input value={form.manufacturingYear} inputMode="numeric" maxLength={4} onChange={set('manufacturingYear')} placeholder={String(thisYear() - 3)} className="rm-input" /></Field>
        <Field label="Colour"><input value={form.vehicleColour} maxLength={30} onChange={set('vehicleColour')} placeholder="Black" className="rm-input" /></Field>
        <Field label="Fuel"><select value={form.fuelType} onChange={set('fuelType')} className="rm-input">{['Petrol', 'Diesel', 'Electric', 'CNG', 'Hybrid'].map((v) => <option key={v}>{v}</option>)}</select></Field>
        <Field label={`Mileage (${mileageUnit({ vehicle_type: form.vehicleType, fuel_type: form.fuelType })})`} hint="What it really does on the road. The fuel cost of your rides is calculated from it."><input value={form.mileage ?? ''} inputMode="decimal" maxLength={5} onChange={set('mileage')} placeholder={two ? '45' : '16'} className="rm-input" /></Field>
      </div>
      {two ? <p className="text-sm text-slate-600">A two-wheeler can take one passenger. Both must wear a helmet.</p> : (
        <>
          <Counter label="Seats in the vehicle" text="With the driver, as on the RC" name="seats" value={Number(form.registeredSeatingCapacity)} min={2} max={9} onChange={(n) => setForm((f) => ({ ...f, registeredSeatingCapacity: n }))} />
          <Field label="Space for bags"><select value={form.bootSpace} onChange={set('bootSpace')} className="rm-input"><option value="none">None</option><option value="small">Small bags</option><option value="medium">Two suitcases</option><option value="large">Three or more suitcases</option></select></Field>
          <CheckRow label="Air conditioning works" checked={form.hasAc} onChange={(v) => setForm((f) => ({ ...f, hasAc: v }))} />
        </>
      )}
    </>
  );
}
