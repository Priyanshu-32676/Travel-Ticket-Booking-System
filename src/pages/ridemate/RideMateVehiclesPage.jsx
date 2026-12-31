import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CarFront, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideVehicleFields, { cleanPlate, vehicleProblem } from '../../components/ridemate/RideVehicleFields';
import { Badge, Button, Empty, Failed, Notice, PageTitle, Sheet, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { getMyRideVerification } from '../../services/rideMemberService';
import { deactivateRideVehicle, mileageUnit, setRideVehicleMileage, updateRideVehicle } from '../../services/rideVehicleService';
import { VEHICLE_LABELS, isTwoWheeler } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { CHECK_STATUS, ITEMS } from '../../utils/rideOnboarding';

const toForm = (v) => ({ vehicleType: v.vehicle_type, manufacturer: v.manufacturer, model: v.model, registrationNumber: v.registration_number, vehicleColour: v.vehicle_colour, fuelType: v.fuel_type, registeredSeatingCapacity: v.registered_seating_capacity, manufacturingYear: v.manufacturing_year ?? '', hasAc: v.has_ac, bootSpace: v.boot_space, mileage: v.mileage ?? '' });

function EditVehicle({ vehicle, onClose, onSaved }) {
  const [form, setForm] = useState(() => toForm(vehicle));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    const wrong = vehicleProblem(form);
    setError(wrong);
    if (wrong) return;
    setBusy(true);
    // The mileage is saved on its own: it needs no new check of the vehicle, except when the fuel changes too.
    let { error: failed } = await updateRideVehicle(vehicle.id, { manufacturer: form.manufacturer, model: form.model, registration_number: cleanPlate(form.registrationNumber), vehicle_colour: form.vehicleColour, fuel_type: form.fuelType,
      registered_seating_capacity: Number(form.registeredSeatingCapacity), manufacturing_year: Number(form.manufacturingYear), has_ac: form.hasAc, boot_space: form.bootSpace });
    if (!failed && (Number(form.mileage) !== Number(vehicle.mileage) || form.fuelType !== vehicle.fuel_type)) ({ error: failed } = await setRideVehicleMileage(vehicle.id, form.mileage));
    setBusy(false);
    if (failed) { setError(failed); return; }
    toast.success('Vehicle saved');
    onSaved();
  }
  return (
    <Sheet open title="Vehicle details" onClose={onClose} footer={<Button className="flex-1" busy={busy} onClick={save}>Save</Button>}>
      <div className="space-y-4">
        {vehicle.verification_status === 'approved' ? <Notice tone="amber">If you change anything except mileage, air conditioning or bag space, we check the vehicle again before the next ride.</Notice> : null}
        <RideVehicleFields form={form} setForm={setForm} />
        {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      </div>
    </Sheet>
  );
}

export default function RideMateVehiclesPage() {
  const { loading, data: v, error, reload } = useLoad(useCallback(() => getMyRideVerification(), []));
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const { hash } = useLocation();
  const ready = Boolean(v);
  useEffect(() => { if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [ready, hash]);
  async function remove(x) {
    if (!await ask({ title: `Remove ${x.manufacturer} ${x.model}?`, text: 'You cannot offer rides with it any more, and its papers are deleted later. You can add it again as a new vehicle.', confirm: 'Remove vehicle', cancel: 'Keep it', danger: true })) return;
    setBusy(true);
    const { error: failed } = await deactivateRideVehicle(x.id);
    setBusy(false);
    if (failed) toast.error(failed); else { toast.success('Vehicle removed'); reload(); }
  }

  const add = <Button to="/customer/ridemate/vehicles/new" icon={Plus}>Add vehicle</Button>;
  if (loading) return <Skeleton n={2} className="h-64" />;
  if (error && !v) return <Failed message={error} onRetry={reload} />;
  const vehicles = v?.vehicles ?? [];
  return (
    <>
      <PageTitle title="My vehicles" text="Keep the papers up to date. A ride cannot be published with an expired one." action={vehicles.length ? add : null} />
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {v?.conflicts ? <Notice tone="amber" className="mb-5" title="We are checking a number plate">You entered a number plate that another member already uses. We tell you when it is decided.</Notice> : null}
      {!vehicles.length ? <Empty icon={CarFront} title="No vehicles registered yet." text="Add your bike, scooter or car to get ready to offer rides." action={v?.profile ? add : <Button to="/customer/ridemate/join">Join RideMate</Button>} /> : (
        <ul className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          {vehicles.map((x) => {
            const status = x.verification_status;
            const approved = x.checks.every((c) => !c.required || c.status === 'approved');
            const state = approved ? ['green', 'Verified'] : status === 'approved' ? ['red', 'Papers needed'] : [CHECK_STATUS[status].tone, status === 'pending' ? 'Not verified yet' : CHECK_STATUS[status].label];
            const seats = isTwoWheeler(x.vehicle_type) ? 1 : x.registered_seating_capacity - 1;
            return (
              <li key={x.id} id={`v${x.id}`} className="rm-card scroll-mt-20 p-4 sm:p-5">
                <div className="flex items-start gap-4">
                  <VehicleCardArtwork type={x.vehicle_type} className="h-16 w-auto shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="rm-h2">{x.manufacturer} {x.model}</h2><Badge tone={state[0]}>{state[1]}</Badge></div>
                    <p className="font-semibold tracking-wide text-ink">{formatRegistrationNumber(x.registration_number)}</p>
                    <p className="text-sm text-slate-600">{[VEHICLE_LABELS[x.vehicle_type], x.manufacturing_year, x.vehicle_colour, x.fuel_type, x.mileage ? `${Number(x.mileage)} ${mileageUnit(x)}` : null, `up to ${seats} passenger${seats === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
                {['rejected', 'resubmission_required', 'suspended'].includes(status) ? <Notice tone="red" className="mt-4" title={status === 'suspended' ? 'This vehicle is suspended' : 'Changes needed'}>{x.rejection_reason || 'Send a corrected document and we look again.'}</Notice> : null}
                {x.licence_fits === false ? <Notice tone="amber" className="mt-4" title="Your licence does not cover this vehicle" action={<Button small to="/customer/ridemate/verification#driving_licence">Open my licence</Button>}>You cannot offer rides with it until we approve a licence with the right class.</Notice> : null}
                {x.manufacturing_year ? null : <Notice tone="amber" className="mt-4" title="The year is missing" action={<Button small onClick={() => setEditing(x)}>Add the year</Button>}>We need it before we can approve the vehicle.</Notice>}
                {x.manufacturing_year && !x.mileage ? <Notice className="mt-4" title="Add the mileage" action={<Button small variant="secondary" onClick={() => setEditing(x)}>Add mileage</Button>}>We calculate the fuel cost of your rides from it. The vehicle is not checked again.</Notice> : null}
                <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                  {x.checks.filter((c) => c.item !== 'details').map((c) => <RideDocUpload key={c.item} check={c} vehicleId={x.id} request={v.requests.find((r) => r.vehicle_id === x.id && r.category === ITEMS[c.item].category && (!r.side || r.side === ITEMS[c.item].side))} onUploaded={reload} />)}
                  {v.requests.filter((r) => r.vehicle_id === x.id && r.category === 'additional').map((r) => <RideDocUpload key={r.id} check={{ item: 'additional', status: 'not_submitted' }} vehicleId={x.id} request={r} onUploaded={reload} />)}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-3">{status === 'suspended' ? null : <Button small variant="quiet" disabled={busy} onClick={() => setEditing(x)}>Change details</Button>}<Button small variant="quiet" className="!text-rose-700" disabled={busy} onClick={() => remove(x)}>Remove vehicle</Button></div>
              </li>
            );
          })}
        </ul>
      )}
      {editing ? <EditVehicle vehicle={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} /> : null}
    </>
  );
}
