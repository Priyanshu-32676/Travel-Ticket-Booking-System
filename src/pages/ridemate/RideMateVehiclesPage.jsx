import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, Clock, Gauge, Pencil, Plus, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import EmptyArt from '../../components/art/EmptyArt';
import RideChecklist from '../../components/ridemate/RideChecklist';
import RideDocUpload from '../../components/ridemate/RideDocUpload';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideVehicleFields, { cleanPlate, vehicleProblem } from '../../components/ridemate/RideVehicleFields';
import { Badge, Button, Failed, Notice, PageTitle, Sheet, Skeleton, ask, useLoad } from '../../components/ridemate/ui';
import { getMyRideVerification } from '../../services/rideMemberService';
import { deactivateRideVehicle, setRideVehicleMileage, updateRideVehicle } from '../../services/rideVehicleService';
import { VEHICLE_LABELS, formatDate, isTwoWheeler } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { CHECK_STATUS, ITEMS, daysLeft, driverSteps, needsMember } from '../../utils/rideOnboarding';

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

const BAD = ['rejected', 'resubmission_required', 'suspended'];
const papersOf = (x) => x.checks.filter((c) => c.item !== 'details');

// One vehicle: what it is, if it may drive, and the one thing to do next. Every paper is one tap away.
function VehicleCard({ vehicle: x, requests, startOpen, busy, onEdit, onRemove, onChanged }) {
  const papers = papersOf(x);
  const asked = requests.filter((r) => r.vehicle_id === x.id);
  const status = x.verification_status;
  const approved = x.checks.every((c) => !c.required || c.status === 'approved');
  const next = papers.find((c) => c.required && needsMember(c.status) && c.status !== 'suspended');
  const waiting = !next && x.checks.some((c) => c.required && ['pending', 'under_review'].includes(c.status));
  const [open, setOpen] = useState(startOpen);
  const [send, setSend] = useState({ item: null, n: 0 });
  const state = approved ? ['green', 'Verified'] : status === 'suspended' ? ['red', 'Suspended'] : next ? ['red', next.status === 'not_submitted' ? 'Papers needed' : 'Needs a fix'] : waiting ? ['amber', 'Being checked'] : [CHECK_STATUS[status].tone, CHECK_STATUS[status].label];
  const insurance = papers.find((c) => c.item === 'insurance');
  const ends = papers.filter((c) => c.expires_at && ['approved', 'expired'].includes(c.status)).sort((a, b) => a.expires_at.localeCompare(b.expires_at))[0];
  const soon = ends ? daysLeft(ends.expires_at) : null;
  const seats = isTwoWheeler(x.vehicle_type) ? 1 : x.registered_seating_capacity - 1;
  const done = papers.filter((c) => c.status === 'approved').length;
  const facts = [
    ['Seats', `${seats} passenger${seats === 1 ? '' : 's'}`, ''],
    ['Insurance', insurance?.status === 'approved' ? 'Approved' : CHECK_STATUS[insurance?.status ?? 'not_submitted'].label, insurance?.status === 'approved' ? 'text-emerald-700' : ['pending', 'under_review'].includes(insurance?.status) ? 'text-amber-800' : 'text-rose-700'],
    ['Next expiry', ends ? formatDate(ends.expires_at) : 'No date yet', soon === null ? '' : soon < 0 ? 'text-rose-700' : soon <= 30 ? 'text-amber-800' : '', ends ? ITEMS[ends.item].label.replace(/ \(.*/, '') : ''],
  ];
  const fix = BAD.includes(status) ? [status === 'suspended' ? 'This vehicle is suspended' : 'Our team asks for a change', x.rejection_reason || 'Send a corrected document and we look again.'] : null;
  return (
    <li id={`v${x.id}`} className="rm-card scroll-mt-20 overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3.5">
          <span className="grid h-[72px] w-[92px] shrink-0 place-items-center rounded-2xl bg-slate-100"><VehicleCardArtwork type={x.vehicle_type} className="h-14 w-auto max-w-[84px]" /></span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2"><h2 className="break-words text-[17px] font-bold leading-tight text-ink">{x.manufacturer} {x.model}</h2><span className="shrink-0"><Badge tone={state[0]}>{state[1]}</Badge></span></div>
            <p className="mt-1 text-[13px] text-slate-600">{[VEHICLE_LABELS[x.vehicle_type], x.vehicle_colour, x.manufacturing_year].filter(Boolean).join(', ')}</p>
            <p className="plate mt-2">{formatRegistrationNumber(x.registration_number)}</p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 px-3 py-3">
          {facts.map(([k, val, tone, sub]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-600">{k}</dt><dd className={`text-[13px] font-bold leading-snug sm:text-sm ${tone || 'text-ink'}`}>{val}{sub ? <span className="block text-[11px] font-medium text-slate-600">{sub}</span> : null}</dd></div>)}
        </dl>
        {fix ? <Notice tone="red" className="mt-3" title={fix[0]}>{fix[1]}</Notice> : null}
        {x.licence_fits === false ? <Notice tone="amber" className="mt-3" title="Your licence does not cover this vehicle" action={<Button small to="/customer/ridemate/verification#driving_licence">Open my licence</Button>}>You cannot offer rides with it until we approve a licence with the right class.</Notice> : null}
        {!x.manufacturing_year ? <Notice tone="amber" className="mt-3" title="The year is missing" action={<Button small onClick={onEdit}>Add the year</Button>}>We need it before we can approve the vehicle.</Notice>
          : !x.mileage ? <button type="button" onClick={onEdit} className="press mt-3 flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-dashed border-slate-300 px-3.5 py-2 text-left"><Gauge className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span className="min-w-0 flex-1 text-sm"><span className="block font-bold text-ink">Add the mileage</span><span className="text-slate-600">It sets the fuel cost of your rides.</span></span><ChevronRight className="h-4 w-4 text-slate-500" aria-hidden="true" /></button> : null}
        {next && status !== 'suspended' ? <Button className="mt-3 w-full" icon={Upload} onClick={() => { setOpen(true); setSend((s) => ({ item: next.item, n: s.n + 1 })); }}>{next.status === 'not_submitted' ? 'Add' : 'Send again'}: {ITEMS[next.item].label}</Button> : null}
        {waiting ? <p className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Clock className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />Nothing to do. Our team is checking it.</p> : null}
      </div>
      <button type="button" aria-expanded={open} aria-controls={`papers-${x.id}`} onClick={() => setOpen((o) => !o)} className="flex min-h-[52px] w-full items-center gap-3 border-t border-slate-100 px-4 text-left text-sm font-bold text-ink hover:bg-slate-50 sm:px-5">
        <span className="min-w-0 flex-1">Papers and photos</span><span className="font-semibold text-slate-600">{done} of {papers.length} approved</span><ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open ? (
        <div id={`papers-${x.id}`} className="step-in px-4 pb-4 sm:px-5">
          <div className="divide-y divide-slate-100">
            {papers.map((c) => <RideDocUpload key={`${c.item}${send.item === c.item ? send.n : ''}`} initialOpen={send.item === c.item} check={c} vehicleId={x.id} request={asked.find((r) => r.category === ITEMS[c.item].category && (!r.side || r.side === ITEMS[c.item].side))} onUploaded={onChanged} />)}
            {asked.filter((r) => r.category === 'additional').map((r) => <RideDocUpload key={r.id} check={{ item: 'additional', status: 'not_submitted' }} vehicleId={x.id} request={r} onUploaded={onChanged} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-3">{status === 'suspended' ? null : <Button small variant="secondary" icon={Pencil} disabled={busy} onClick={onEdit}>Change details</Button>}<Button small variant="quiet" className="!text-rose-700" disabled={busy} onClick={onRemove}>Remove vehicle</Button></div>
        </div>
      ) : null}
    </li>
  );
}

// No vehicle yet: what is needed before the first ride, each step with its own way in. Nobody who is a member is asked to join again.
function FirstVehicle({ v }) {
  const member = Boolean(v?.profile?.membership_status);
  const steps = member ? driverSteps(v) : [];
  const needs = [['Papers', 'RC, insurance and pollution certificate'], ['Photos', 'Front, rear and one side'], ['Time', 'About five minutes']];
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <section className="rm-card flex flex-col items-center px-5 py-7 text-center">
        <EmptyArt type="car" />
        <h2 className="mt-5 text-lg font-bold text-ink">No vehicles registered yet.</h2><p className="mt-1 max-w-xs text-slate-600">Add your bike, scooter or car to offer rides.</p>
        <dl className="my-5 w-full space-y-2 text-left text-sm">{needs.map(([k, t]) => <div key={k} className="flex gap-3"><dt className="w-16 shrink-0 text-slate-600">{k}</dt><dd className="font-semibold text-ink">{t}</dd></div>)}</dl>
        {member ? <Button className="w-full" icon={Plus} to="/customer/ridemate/vehicles/new">Add vehicle</Button> : <><p className="mb-3 text-sm text-slate-600">First we need your name, date of birth and city.</p><Button className="w-full" to="/customer/ridemate/join">Add my details</Button></>}
      </section>
      {steps.length ? <section className="rm-card p-4 sm:p-5"><h2 className="rm-h2 mb-3">Before your first ride</h2><RideChecklist steps={steps.filter((s) => s.id !== 'vehicle')} /></section> : null}
    </div>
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

  if (loading) return <Skeleton n={2} className="h-64" />;
  if (error && !v) return <Failed message={error} onRetry={reload} />;
  const vehicles = v?.vehicles ?? [];
  const open = vehicles.length && v.profile?.membership_status ? driverSteps(v).filter((s) => s.id !== 'vehicle' && ['todo', 'problem'].includes(s.state)) : [];
  return (
    <>
      <PageTitle title="My vehicles" className="max-md:!mb-0" action={vehicles.length ? <Button to="/customer/ridemate/vehicles/new" icon={Plus} className="max-md:hidden">Add vehicle</Button> : null} />
      {error ? <div className="mb-5"><Failed message={error} onRetry={reload} /></div> : null}
      {v?.conflicts ? <Notice tone="amber" className="mb-5" title="We are checking a number plate">You entered a number plate that another member already uses. We tell you when it is decided.</Notice> : null}
      {open.length ? <Notice tone="amber" className="mb-5" title={`${open.length} step${open.length === 1 ? '' : 's'} left before you can offer a ride`} action={<Button small to={open[0].to ?? '/customer/ridemate/verification'}>{open[0].label}</Button>}>{open.map((s) => s.label).join(', ')}</Notice> : null}
      {!vehicles.length ? <FirstVehicle v={v} /> : (
        <>
          <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
            {vehicles.map((x) => <VehicleCard key={x.id} vehicle={x} requests={v.requests} startOpen={hash === `#v${x.id}`} busy={busy} onEdit={() => setEditing(x)} onRemove={() => remove(x)} onChanged={reload} />)}
          </ul>
          <Link to="/customer/ridemate/vehicles/new" className="press mt-4 flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-400 bg-white text-[15px] font-bold text-ink md:hidden"><Plus className="h-5 w-5 text-action-700" aria-hidden="true" />Add vehicle</Link>
        </>
      )}
      {editing ? <EditVehicle vehicle={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} /> : null}
    </>
  );
}
