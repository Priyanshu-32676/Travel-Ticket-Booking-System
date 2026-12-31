import { useCallback, useState } from 'react';
import { CarFront, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import { Badge, Button, Empty, Failed, Notice, PageTitle, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { VEHICLE_DOCUMENTS, getMyRideDocuments } from '../../services/rideDocumentService';
import { deactivateRideVehicle, getMyRideVehicles, updateRideVehicle } from '../../services/rideVehicleService';
import { VEHICLE_LABELS, isTwoWheeler } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { vehicleReady } from '../../utils/rideOnboarding';

const load = async () => {
  const [v, d] = await Promise.all([getMyRideVehicles(), getMyRideDocuments()]);
  return { data: { vehicles: v.data, documents: d.data }, error: v.error || d.error };
};

export default function RideMateVehiclesPage() {
  const { loading, data, error, reload } = useLoad(load);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action, done) => {
    setBusy(true);
    const { error: failed } = await action();
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success(done);
    reload();
  }, [reload]);
  async function recolour(v) {
    const colour = await ask({ title: 'Change the colour', text: 'Passengers use it to find you.', input: { label: 'Colour', value: v.vehicle_colour, max: 30, min: 3 }, confirm: 'Save' });
    if (colour) run(() => updateRideVehicle(v.id, colour), 'Colour saved');
  }
  async function remove(v) {
    if (await ask({ title: `Remove ${v.manufacturer} ${v.model}?`, text: 'You cannot offer new rides with it. To use the same number plate again you must contact us.', confirm: 'Remove vehicle', cancel: 'Keep it', danger: true })) run(() => deactivateRideVehicle(v.id), 'Vehicle removed');
  }

  const add = <Button to="/customer/ridemate/vehicles/new" icon={Plus}>Add vehicle</Button>;
  if (loading) return <Skeleton n={2} className="h-64" />;
  if (!data || (error && !data.vehicles.length)) return <Failed message={error} onRetry={reload} />;
  const active = data.vehicles.filter((v) => v.is_active);
  const removed = data.vehicles.length - active.length;
  return (
    <>
      <PageTitle title="My vehicles" text="Keep the papers up to date. A ride cannot be published with an expired one." action={active.length ? add : null} />
      {!active.length ? <Empty icon={CarFront} title="No vehicles registered yet." text="Add your bike, scooter or car to get ready to offer rides." action={add} /> : (
        <ul className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          {active.map((v) => {
            const ready = vehicleReady(v, data.documents);
            const state = v.verification_status === 'rejected' ? ['red', 'Not approved'] : ready ? ['green', 'Ready for rides'] : v.verification_status === 'approved' ? ['red', 'Papers needed'] : ['amber', 'In review'];
            return (
              <li key={v.id} className="rm-card p-4 sm:p-5">
                <div className="flex items-start gap-4">
                  <VehicleCardArtwork type={v.vehicle_type} className="h-16 w-auto shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="rm-h2">{v.manufacturer} {v.model}</h2><Badge tone={state[0]}>{state[1]}</Badge></div>
                    <p className="font-semibold tracking-wide text-ink">{formatRegistrationNumber(v.registration_number)}</p>
                    <p className="text-sm text-slate-600">{VEHICLE_LABELS[v.vehicle_type]} &middot; {v.vehicle_colour} &middot; {v.fuel_type} &middot; up to {isTwoWheeler(v.vehicle_type) ? 1 : v.registered_seating_capacity - 1} passenger{isTwoWheeler(v.vehicle_type) || v.registered_seating_capacity === 2 ? '' : 's'}</p>
                  </div>
                </div>
                {v.verification_status === 'rejected' ? <Notice tone="red" className="mt-4" title="Changes needed">{v.rejection_reason || 'Upload a corrected document and we look again.'}</Notice> : null}
                <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                  {VEHICLE_DOCUMENTS.map((d) => <RideDocUpload key={d.category} docCategory={d.category} documents={data.documents} vehicleId={v.id} requireExpiry={d.expiry} optional={d.optional} onUploaded={reload} />)}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-3"><Button small variant="quiet" disabled={busy} onClick={() => recolour(v)}>Change colour</Button><Button small variant="quiet" className="!text-rose-700" disabled={busy} onClick={() => remove(v)}>Remove vehicle</Button></div>
              </li>
            );
          })}
        </ul>
      )}
      {removed ? <p className="mt-5 text-sm text-slate-600">{removed} removed vehicle{removed > 1 ? 's are' : ' is'} not shown.</p> : null}
    </>
  );
}
