import { useCallback, useState } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import RideAdminCleanup from './RideAdminCleanup';
import { Badge, Button, Card, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';
import { getRideAdminOverview, setRideFeatureFlag } from '../../services/rideBookingService';
import { getRideCompliance, setFraudMaximum, setRideComplianceItem } from '../../services/ridePolicyService';
import { getGatewayState, getPaymentTesters, rupees, setContributionRates, setPaymentMode, setPaymentTester, setPaymentTiming, setPlatformFee } from '../../services/ridePaymentService';

const GROUPS = [
  ['Rides', 'Rides that are already booked go on when you switch something off.', [
    ['public_rides_enabled', 'RideMate rides', 'The main switch for offering, finding and requesting rides.'], ['ride_publishing_enabled', 'Ride publishing', 'Drivers can publish new rides.'],
    ['passenger_requests_enabled', 'Passenger requests', 'Passengers can ask for a ride, and drivers can answer.'], ['bookings_enabled', 'Seat bookings', 'Passengers can ask for a seat.'],
    ['car_pooling_enabled', 'Car pooling', 'New rides and bookings with cars.'], ['bike_pooling_enabled', 'Bike pooling', 'New rides and bookings with motorcycles.'], ['scooty_pooling_enabled', 'Scooty pooling', 'New rides and bookings with scooties.'],
  ]],
  ['RideMate', '', [
    ['maintenance_mode', 'Maintenance mode', 'Pauses all of RideMate for members.'], ['membership_enabled', 'New memberships', 'People can join RideMate.'], ['vehicle_registration_enabled', 'Vehicle registration', 'Members can add vehicles.'],
    ['chat_enabled', 'Chat', 'For confirmed bookings.'], ['live_location_enabled', 'Live location', 'The driver can share the position during a ride.'], ['college_rides_enabled', 'Communities', 'Rides only for one college or workplace.'],
  ]],
];
const PAYMENT = ['payments_enabled', 'Razorpay payments', 'Off: no new payment can start. Open payments, refunds and payouts are still recorded.'];
const MODES = [['test', 'Sandbox', 'For trying it out. Razorpay test money, only for your testers. No approval needed.'], ['live', 'Live', 'Real money, for all passengers. Needs the approvals.']];
const KEYS = { ready: ['green', 'Keys work'], missing: ['amber', 'Keys missing'], refused: ['red', 'Razorpay refuses the keys'] };
const FRAUD = ['fraud_assistance_enabled', 'Fraud assistance', 'Members can ask for a voluntary payment. The website never sends money by itself.'];
const WORK = [
  ['payments&show=payout_due', 'Driver payouts', 'Pay by UPI and record the UTR'], ['payments&show=refund_due', 'Refunds', 'Refunds that are due and their state'], ['payments&show=on_hold', 'Payments on hold', 'Decide: driver or passenger'],
  ['claims', 'Fraud assistance requests', 'Check, approve, decline'], ['members', 'Suspend a member', 'Open a member and take a decision'], ['suspended-members', 'Bring a member back', 'Members who are suspended now'],
  ['states', 'States', 'Open or close each State and vehicle type'], ['legal', 'Legal requirements', 'Record licences and approvals'], ['audit', 'Audit log', 'Who changed what, when and why'],
];
// What no switch may change, why, and how the owner can change it all the same.
const FIXED = [
  ['Fraud assistance is at most ₹1,000', 'The published Fraud Assistance Policy says so.', 'A new version of the policy, approved by you.'],
  ['The driver never earns from a ride', 'Private vehicles may not carry people for hire without a permit (Motor Vehicles Act, section 66). The cost is always divided by everyone in the vehicle.', 'A permit for commercial transport. That would be a different service.'],
  ['At most 14 rides in 7 days for each driver', 'The published Carpooling Policy says so, and Maharashtra’s pooling rules set the same limit. More looks like a taxi.', 'Written advice of a lawyer and a new version of the policy.'],
  ['Maharashtra: cars only, at most 25% for each passenger and 50% in total', 'The State’s rules for pooling in private cars.', 'A change of the State’s rules.'],
  ['Licence, RC and insurance are checked before a ride is published', 'The Motor Vehicles Act asks every driver for them, and the Driver Agreement promises the check.', 'Not changeable. Reviewers approve documents under Documents to check.'],
];

async function act(promise, message, reload) {
  const { error } = await promise;
  if (error) toast.error(error);
  else { toast.success(message); reload(); }
}

// One place for the whole step: write down each missing document, then the switch goes on.
function TurnOnForm({ items, label, flag, turnOn, onDone }) {
  const [docs, setDocs] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key, field, value) => setDocs((d) => ({ ...d, [key]: { ...d[key], [field]: value } }));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    let failed = null;
    for (const i of items) {
      if (failed) break;
      ({ error: failed } = await setRideComplianceItem(i.key, true, docs[i.key].reference.trim(), docs[i.key].note.trim()));
    }
    if (!failed) ({ error: failed } = await (turnOn ?? ((note) => setRideFeatureFlag(flag, true, note)))(`Turned on with: ${items.map((i) => docs[i.key].reference.trim()).join('; ')}`));
    setBusy(false);
    if (failed) setError(failed);
    else { toast.success(`Turned on: ${label}`); onDone(); }
  }
  return (
    <form onSubmit={save} className="space-y-5 text-sm">
      <p className="text-slate-700">Fill this in from the document in your hand. It is saved with your name and the time, and it is what you show if somebody asks. The website cannot check it for you.</p>
      {items.map((i) => (
        <fieldset key={i.key} className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <legend className="px-1 font-semibold text-ink">{i.title}</legend>
          <p><Badge tone="amber">{i.basis === 'provider' ? 'Razorpay asks for it' : 'The law asks for it'}</Badge></p>
          <p className="text-slate-700"><strong className="text-ink">Reason:</strong> {i.detail}</p>
          <p className="text-slate-700"><strong className="text-ink">What you need:</strong> {i.evidence}</p>
          <p className="text-slate-700"><strong className="text-ink">How to get it:</strong> {i.steps}</p>
          <Field label="Number, or date and sender"><input required minLength={5} maxLength={200} value={docs[i.key]?.reference ?? ''} onChange={(e) => set(i.key, 'reference', e.target.value)} className="rm-input" /></Field>
          <Field label="Who gave it, when, and what does it allow?"><textarea required minLength={20} maxLength={1000} rows={3} value={docs[i.key]?.note ?? ''} onChange={(e) => set(i.key, 'note', e.target.value)} className="rm-input" /></Field>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 font-semibold text-ink"><input required type="checkbox" className="h-5 w-5 shrink-0 accent-ink" checked={docs[i.key]?.have ?? false} onChange={(e) => set(i.key, 'have', e.target.checked)} />I have this document in writing</label>
        </fieldset>
      ))}
      {error ? <Notice tone="red" role="alert">{error}</Notice> : null}
      <Button type="submit" busy={busy} className="w-full">Save and turn on</Button>
    </form>
  );
}

// Who may use Sandbox, and whether Razorpay accepts the keys.
function Sandbox({ mode, allowed }) {
  const testers = useLoad(getPaymentTesters);
  const keys = useLoad(getGatewayState);
  const [email, setEmail] = useState('');
  const state = KEYS[keys.data?.[mode]];
  async function change(address, on) {
    const { error } = await setPaymentTester(address, on);
    if (error) { toast.error(error); return; }
    setEmail(''); toast.success(on ? 'Tester added' : 'Tester removed'); testers.reload();
  }
  return (
    <div className="mt-4 space-y-4 border-t border-slate-100 pt-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-ink">{mode === 'test' ? 'Razorpay test keys' : 'Razorpay live keys'}</p>{keys.loading ? <span className="text-slate-600">Checking…</span> : <Badge tone={state?.[0] ?? 'grey'}>{state?.[1] ?? 'Could not check'}</Badge>}</div>
      {mode === 'test' && keys.data?.test === 'missing' ? (
        <ol className="list-decimal space-y-1 pl-5 text-slate-700"><li>Razorpay Dashboard: switch to Test Mode, then Account & Settings, API Keys, Generate Test Key.</li><li>Supabase: Edge Functions, Secrets. Save the Key ID as <code className="break-all">RIDEMATE_RAZORPAY_TEST_KEY_ID</code> and the Key Secret as <code className="break-all">RIDEMATE_RAZORPAY_TEST_KEY_SECRET</code>. Never send them in a chat.</li></ol>
      ) : null}
      {mode === 'live' && keys.data?.live === 'missing' ? <p className="text-slate-700">The saved Razorpay key is missing or is a test key. Live payments need the live key in Supabase, Edge Functions, Secrets.</p> : null}
      {mode === 'test' ? (
        <div>
          <p className="font-semibold text-ink">Testers</p>
          <p className="text-slate-600">Add two normal RideMate members: one offers a ride with a share, the other books and pays it. Nobody else sees these rides.</p>
          {testers.data?.length ? <ul className="mt-2 divide-y divide-slate-100">{testers.data.map((p) => <li key={p.user_id} className="flex items-center justify-between gap-3 py-1"><span className="min-w-0 break-words"><span className="font-semibold text-ink">{p.name ?? 'Member'}</span> <span className="text-slate-600">{p.email}</span></span>{allowed ? <Button small variant="quiet" className="!text-rose-700" onClick={() => change(p.email, false)}>Remove</Button> : null}</li>)}</ul> : testers.loading ? null : <p className="mt-2 text-slate-700">{testers.error || 'No testers yet.'}</p>}
          {allowed ? <form onSubmit={(e) => { e.preventDefault(); change(email.trim(), true); }} className="mt-3 flex flex-wrap items-end gap-3"><Field label="E-mail of a member" className="min-w-[12rem] flex-1"><input required type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className="rm-input" /></Field><Button type="submit" variant="secondary">Add tester</Button></form> : null}
        </div>
      ) : null}
    </div>
  );
}

export default function RideSettingsPanel() {
  const { loading, data, error, reload } = useLoad(useCallback(async () => {
    const [overview, legal] = await Promise.all([getRideAdminOverview(), getRideCompliance()]);
    return { data: overview.data ? { ...overview.data, items: legal.data?.items ?? [] } : null, error: overview.error };
  }, []));
  const [opening, setOpening] = useState(null); // { flag, label, items } of a locked switch
  const [form, setForm] = useState(null); // { kind: 'fee' | 'rates' | 'fraud', ... }
  if (loading) return <Skeleton n={3} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { flags = {}, items, is_super_admin: allowed = false } = data;
  const live = flags.payment_mode === 'live';
  // The payment switch itself has no lock. Only the step from Sandbox to Live asks for documents.
  const missing = (flag) => (flag === 'payments_enabled' && !live ? [] : items.filter((i) => i.status !== 'documented' && i.needed_for.includes(flag)));

  async function toggle(flag, label, on) {
    const back = !on && missing(flag).length ? ` You can switch it on again only when this is on record: ${missing(flag).map((i) => i.title).join(', ')}.` : '';
    const note = await ask({ title: `${on ? 'Turn on' : 'Turn off'} ${label}?`, text: `This changes the live website for everyone.${back}`, input: { label: 'Who approved this, and why?', min: 10 }, confirm: on ? 'Turn on' : 'Turn off', danger: true });
    if (note) act(setRideFeatureFlag(flag, on, note), 'Setting saved', reload);
  }
  async function changeMode(mode) {
    if (mode === (live ? 'live' : 'test')) return;
    const need = items.filter((i) => i.status !== 'documented' && i.needed_for.includes('payments_enabled'));
    if (mode === 'live' && need.length) { setOpening({ flag: 'payments_enabled', label: 'live payments', items: need, turnOn: goLive }); return; }
    const note = await ask({ title: mode === 'live' ? 'Take real payments?' : 'Back to Sandbox?', text: mode === 'live' ? (flags.payments_enabled ? 'Razorpay payments are on, so passengers can pay real money at once.' : 'Real money moves as soon as you turn Razorpay payments on.') : 'No new live payment can start. Refunds and payouts of live payments go on.', input: { label: 'Who approved this, and why?', min: 10 }, confirm: mode === 'live' ? 'Go live' : 'Use Sandbox', danger: mode === 'live' });
    if (note) act(setPaymentMode(mode, note), 'Setting saved', reload);
  }
  async function goLive(note) {
    const result = await setPaymentMode('live', note);
    return result.error || flags.payments_enabled ? result : setRideFeatureFlag('payments_enabled', true, note);
  }
  async function changeTiming(timing) {
    if (timing === flags.payment_timing) return;
    const note = await ask({ title: timing === 'after' ? 'Passengers pay after the ride?' : 'Passengers pay before the ride?', text: timing === 'after' ? 'The ride starts without payment. The driver gets the share only after the passenger has paid. Bookings that exist keep their rule.' : 'The passenger gets the start code only after paying. Bookings that exist keep their rule.', input: { label: 'Who approved this, and why?', min: 10 }, confirm: 'Save' });
    if (note) act(setPaymentTiming(timing, note), 'Setting saved', reload);
  }
  async function save(e) {
    e.preventDefault();
    const f = form; setForm(null);
    if (f.kind === 'fee') act(setPlatformFee(Number(f.car), Number(f.bike), Number(f.transaction), f.note), 'Fee saved', reload);
    else if (f.kind === 'rates') act(setContributionRates(Number(f.car), Number(f.bike), f.note), 'Limit saved', reload);
    else act(setFraudMaximum(Number(f.amount), f.note), 'Limit saved', reload);
  }
  const row = ([f, l, text]) => {
    const on = Boolean(flags[f]);
    const need = on ? [] : missing(f);
    return (
      <li key={f} className="py-3 text-sm">
        <div className="flex items-center justify-between gap-4"><span><span className="block font-semibold text-ink">{l}</span><span className="text-slate-600">{text}</span>{need.length ? <span className="mt-1 flex items-center gap-1.5 font-semibold text-amber-900"><Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Asks for: {need.map((i) => i.title).join(', ')}</span> : null}</span>
          <button type="button" role="switch" aria-checked={on} aria-label={l} disabled={!allowed} onClick={() => (need.length ? setOpening({ flag: f, label: l, items: need }) : toggle(f, l, !on))} className="flex min-h-[44px] shrink-0 items-center gap-2 font-semibold text-ink disabled:cursor-not-allowed"><span className="w-6 text-right">{on ? 'On' : 'Off'}</span><span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${on ? 'justify-end bg-emerald-700' : need.length ? 'justify-start bg-slate-300' : 'justify-start bg-slate-400'}`}><span className="grid h-5 w-5 place-items-center rounded-full bg-white">{need.length ? <Lock className="h-3 w-3 text-slate-600" /> : null}</span></span></button>
        </div>
      </li>
    );
  };
  const change = (label, next) => (allowed ? <Button small className="shrink-0 whitespace-nowrap" variant="secondary" onClick={() => setForm({ ...next, note: '' })}>{label}</Button> : null);
  const facts = (rows) => <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{rows.map(([l, v]) => <div key={l}><dt className="text-slate-600">{l}</dt><dd className="font-display text-xl font-bold text-ink">{v}</dd></div>)}</dl>;
  const input = (k, label, props) => <Field label={label} hint={props.hint}><input required type="number" min="0" step="0.01" {...{ ...props, hint: undefined }} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="rm-input" /></Field>;

  return (
    <div className="space-y-5">
      {allowed ? null : <Notice tone="amber" title="You can read the settings">Only a Super Admin can change them. Your other work as a reviewer is not affected.</Notice>}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="grid gap-5">{GROUPS.map(([title, text, rows]) => <Card key={title} title={title} text={text || undefined}><ul className="divide-y divide-slate-100">{rows.map(row)}</ul></Card>)}</div>
        <div className="grid gap-5">
          <Card title="Payments" text="The passenger pays into your Razorpay account. You send the driver’s share by UPI." action={<Badge tone={!flags.payments_enabled ? 'grey' : live ? 'green' : 'blue'}>{!flags.payments_enabled ? 'Off' : live ? 'On, real money' : 'On, Sandbox'}</Badge>}>
            <ul className="divide-y divide-slate-100">{row(PAYMENT)}</ul>
            <fieldset className="mt-3 border-t border-slate-100 pt-4" disabled={!allowed}>
              <legend className="float-left mb-2 w-full text-sm font-semibold text-ink">Real money or a test?</legend>
              <div className="clear-both grid gap-2 sm:grid-cols-2">{MODES.map(([v, l, text]) => (
                <label key={v} className={`flex cursor-pointer gap-3 rounded-2xl border p-3 text-sm ${(live ? 'live' : 'test') === v ? 'border-ink bg-slate-50' : 'border-slate-200'}`}><input type="radio" name="mode" className="mt-0.5 h-5 w-5 shrink-0 accent-ink" checked={(live ? 'live' : 'test') === v} onChange={() => changeMode(v)} /><span><span className="block font-semibold text-ink">{l}</span><span className="text-slate-600">{text}</span></span></label>
              ))}</div>
            </fieldset>
            <Sandbox key={live ? 'live' : 'test'} mode={live ? 'live' : 'test'} allowed={allowed} />
            <fieldset className="mt-4 border-t border-slate-100 pt-4" disabled={!allowed}>
              <legend className="float-left mb-2 w-full text-sm font-semibold text-ink">When does the passenger pay?</legend>
              <div className="clear-both grid gap-2 sm:grid-cols-2">{[['after', 'After the ride', 'The total is due when the ride is completed.'], ['before', 'Before the ride', 'No start code without payment.']].map(([v, l, text]) => (
                <label key={v} className={`flex cursor-pointer gap-3 rounded-2xl border p-3 text-sm ${flags.payment_timing === v ? 'border-ink bg-slate-50' : 'border-slate-200'}`}><input type="radio" name="timing" className="mt-0.5 h-5 w-5 shrink-0 accent-ink" checked={flags.payment_timing === v} onChange={() => changeTiming(v)} /><span><span className="block font-semibold text-ink">{l}</span><span className="text-slate-600">{text}</span></span></label>
              ))}</div>
            </fieldset>
          </Card>
          <Card title="Platform fee" text="Passengers pay this to YatraSetu on top of the driver's share. A change applies to rides published afterwards." action={change('Change fee', { kind: 'fee', car: Number(flags.car_fee_percent ?? 0), bike: Number(flags.two_wheeler_fee_percent ?? 0), transaction: (flags.transaction_fee_paise ?? 0) / 100 })}>
            {facts([['Cars', `${Number(flags.car_fee_percent ?? 0)}%`], ['Two-wheelers', `${Number(flags.two_wheeler_fee_percent ?? 0)}%`], ['Transaction fee', rupees(flags.transaction_fee_paise)]])}
            <p className="mt-3 text-sm text-slate-600">{flags.payments_enabled ? 'The transaction fee is charged once per booking. Razorpay takes its own charge out of what you receive.' : 'Nothing is charged while Razorpay payments are off.'}</p>
          </Card>
          <Card title="Petrol and toll limit" text="The most a driver may ask per km, divided by everyone in the vehicle." action={change('Change limit', { kind: 'rates', car: (flags.car_paise_per_km ?? 0) / 100, bike: (flags.two_wheeler_paise_per_km ?? 0) / 100 })}>
            {facts([['Cars', rupees(flags.car_paise_per_km)], ['Two-wheelers', rupees(flags.two_wheeler_paise_per_km)]])}
          </Card>
          <Card title="Fraud assistance" action={change('Change amount', { kind: 'fraud', amount: (flags.fraud_assistance_max_paise ?? 100000) / 100 })}>
            <ul className="divide-y divide-slate-100">{row(FRAUD)}</ul>
            <div className="mt-2">{facts([['Highest amount', rupees(flags.fraud_assistance_max_paise ?? 100000)]])}</div>
          </Card>
        </div>
      </div>
      <Card title="Manage">
        <ul className="grid grid-cols-1 gap-x-8 text-sm sm:grid-cols-2 xl:grid-cols-3">{WORK.map(([to, l, text]) => <li key={to}><Button variant="quiet" to={`?section=${to}`} className="!flex w-full !justify-between !px-0 text-left"><span><span className="block font-semibold text-ink">{l}</span><span className="block font-normal text-slate-600">{text}</span></span><ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /></Button></li>)}</ul>
      </Card>
      <Card title="Rules that no switch changes" text="They come from the law or from a policy you have published.">
        <ul className="divide-y divide-slate-100 text-sm">{FIXED.map(([l, why, how]) => <li key={l} className="py-3"><p className="font-semibold text-ink">{l}</p><p className="mt-1 text-slate-700"><strong className="text-ink">Reason:</strong> {why}</p><p className="mt-1 text-slate-700"><strong className="text-ink">To change it:</strong> {how}</p></li>)}</ul>
      </Card>
      <RideAdminCleanup />
      <Sheet open={Boolean(opening)} title={`Turn on ${opening?.label ?? ''}`} onClose={() => setOpening(null)}>
        {opening ? <TurnOnForm {...opening} onDone={() => { setOpening(null); reload(); }} /> : null}
      </Sheet>
      <Sheet open={Boolean(form)} title={{ fee: 'Change the platform fee', rates: 'Change the limit', fraud: 'Change the highest amount' }[form?.kind] ?? ''} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {form.kind === 'fee' ? <>{input('car', 'Cars (% of the share)', { max: 100, step: '0.1' })}{input('bike', 'Two-wheelers (% of the share)', { max: 100, step: '0.1' })}{input('transaction', 'Transaction fee per booking (₹)', { max: 100, step: '0.5' })}</> : null}
            {form.kind === 'rates' ? <>{input('car', 'Running cost per km for a car (₹)', { min: 1, max: 30, hint: 'Petrol and toll only, ₹1 to ₹30' })}{input('bike', 'Running cost per km for a two-wheeler (₹)', { min: 0.5, max: 10, hint: '₹0.50 to ₹10' })}</> : null}
            {form.kind === 'fraud' ? input('amount', 'Highest amount for one incident (₹)', { min: 1, max: 1000, step: 1, hint: 'At most ₹1,000, as the published policy says' }) : null}
            <Field label={form.kind === 'rates' ? 'How did you work this out?' : 'Who approved this, and why?'}><textarea required minLength={10} rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">{form.kind === 'fee' ? 'Save fee' : 'Save limit'}</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
