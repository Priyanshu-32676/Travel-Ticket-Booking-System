import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Car, FileCheck2, FileClock, ShieldAlert, UserRoundCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import RideAdminCleanup from './RideAdminCleanup';
import { REPORT_CATEGORIES } from './RideReportForm';
import { Badge, Button, Card, CheckRow, Empty, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';
import {
  getGeoUsage, getRideAdminMetrics, getRideAdminOverview, getRideAdminReports, getRideAdminReviews, setRideFeatureFlag, setRideRegions, setRideReviewHidden, resolveRideDispute, openRideEvidence, updateRideReport,
} from '../../services/rideBookingService';
import { getRideReviewCounts } from '../../services/rideVerificationService';
import { getRideAdminPayments, markRidePayoutDone, resolveRidePayment, rupees, setContributionRates, setPlatformFee, syncRideRefund, upiPayLink } from '../../services/ridePaymentService';
import { INDIAN_STATES } from '../../utils/indianStates';
import { BOOKING_STATUS, formatAgo, formatRideTime, istDate } from '../../utils/rideFormat';

async function act(promise, message, reload) {
  const { error } = await promise;
  if (error) toast.error(error);
  else { toast.success(message); reload(); }
}
// Lists that load 30 rows at a time.
export function usePages(fetcher) {
  const [state, setState] = useState({ loading: true, rows: [], more: false, error: '' });
  const load = useCallback(async (offset = 0) => {
    const { data, error } = await fetcher(offset);
    setState((s) => ({ loading: false, rows: error ? s.rows : offset ? [...s.rows, ...data] : data ?? [], more: data?.length === 30, error: error || '' }));
  }, [fetcher]);
  useEffect(() => { load(); }, [load]);
  return [state, load];
}
export function Pages({ state, load, empty, children }) {
  if (state.loading) return <Skeleton n={3} className="h-28" />;
  if (state.error && !state.rows.length) return <Failed message={state.error} onRetry={() => load()} />;
  if (!state.rows.length) return <Empty title={empty} />;
  return <><div className="space-y-3">{state.rows.map(children)}</div>{state.more ? <Button variant="secondary" className="mt-4" onClick={() => load(state.rows.length)}>Show 30 more</Button> : null}</>;
}

// 1. Overview -------------------------------------------------------------------------------------------------
const WAITING = [
  ['urgent', 'Emergency reports', 'reports', ShieldAlert], ['reports', 'Open safety reports', 'reports', AlertTriangle], ['rides', 'Rides without valid papers', 'flagged', AlertTriangle], ['corrected', 'Corrected documents', 'corrected', FileCheck2],
  ['identity', 'IDs and photos', 'identity', FileCheck2], ['driver', 'Driving licences', 'driver', FileCheck2], ['student', 'College IDs', 'student', FileCheck2], ['photos', 'Vehicle photos', 'photos', FileCheck2], ['papers', 'RC and other papers', 'papers', FileCheck2], ['insurance', 'Insurance', 'insurance', FileCheck2],
  ['members', 'Members to approve', 'check-members', UserRoundCheck], ['vehicles', 'Vehicles to approve', 'check-vehicles', Car], ['conflicts', 'Number plates used twice', 'conflicts', Car], ['expiring', 'Papers ending within 30 days', 'documents', FileClock],
];
const PERIOD = [['new_members', 'New members'], ['rides', 'Rides planned'], ['completed_rides', 'Rides completed'], ['cancelled_rides', 'Rides cancelled'], ['requests', 'Ride requests'], ['bookings', 'Seat requests'], ['accepted', 'Seats accepted'], ['reports', 'Safety reports']];
const daysAgo = (n) => istDate(Date.now() - n * 86400000);

function Tile({ label, value, note }) {
  return <div className="rm-card p-4"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink">{value}{note ? <span className="ml-2 font-sans text-sm font-normal text-slate-600">{note}</span> : null}</dd></div>;
}
export function RideOverviewPanel() {
  const [range, setRange] = useState(() => ({ from: daysAgo(29), to: daysAgo(0) }));
  const metrics = useLoad(useCallback(() => getRideAdminMetrics(range.from, range.to), [range]));
  const now = useLoad(getRideAdminOverview);
  const queues = useLoad(getRideReviewCounts);
  const { waiting, period: p } = metrics.data ?? {};
  const w = waiting && queues.data ? { ...waiting, ...queues.data } : null;
  const flags = now.data?.flags ?? {};
  const total = now.data?.metrics ?? {};
  const urgent = WAITING.filter(([k]) => w?.[k]);
  return (
    <div className="space-y-8">
      {now.data ? <Notice tone={flags.maintenance_mode ? 'red' : flags.public_rides_enabled ? 'green' : 'amber'} title={flags.maintenance_mode ? 'RideMate is paused for maintenance' : flags.public_rides_enabled ? 'Rides are open' : 'Rides are closed'}>{flags.public_rides_enabled ? `Bookings ${flags.bookings_enabled ? 'on' : 'off'}, chat ${flags.chat_enabled ? 'on' : 'off'}, live location ${flags.live_location_enabled ? 'on' : 'off'}, payments ${flags.payments_enabled ? 'on' : 'off'}.` : 'Members can register and send documents. They cannot offer, find or book rides.'}</Notice> : null}
      <section aria-labelledby="waiting"><h2 id="waiting" className="rm-h2 mb-3">Needs you now</h2>
        {metrics.loading || queues.loading ? <Skeleton n={2} className="h-16" /> : !w ? <Failed message={metrics.error || queues.error} onRetry={() => { metrics.reload(); queues.reload(); }} /> : urgent.length ? (
          <>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {urgent.map(([k, label, to, Icon]) => <li key={k}><Link to={`?section=${to}`} className={`rm-card rm-card-link flex items-center gap-4 p-4 ${k === 'urgent' ? '!border-rose-300 !bg-rose-50' : ''}`}><Icon className={`h-6 w-6 shrink-0 ${k === 'urgent' ? 'text-rose-700' : 'text-slate-600'}`} aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{label}</span></span><span className="font-display text-2xl font-bold tabular-nums text-ink">{w[k]}</span></Link></li>)}
            </ul>
            {w.oldest_document_at ? <p className="mt-3 text-sm text-slate-600">Oldest waiting document: {formatAgo(w.oldest_document_at)}.</p> : null}
          </>
        ) : <p className="rm-card p-5 text-sm text-slate-700">Nothing is waiting. All documents, members, vehicles and reports are done.</p>}
      </section>
      <section aria-labelledby="period">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="period" className="rm-h2">In this period</h2>
          <div className="flex flex-wrap items-end gap-2">
            {[[6, '7 days'], [29, '30 days'], [89, '90 days']].map(([n, l]) => <button key={n} type="button" className="rm-chip" aria-pressed={range.from === daysAgo(n) && range.to === daysAgo(0)} onClick={() => setRange({ from: daysAgo(n), to: daysAgo(0) })}>{l}</button>)}
            <label className="text-sm font-semibold text-ink"><span className="sr-only">From</span><input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} className="rm-input !min-h-[40px] !py-1.5 text-sm" /></label>
            <label className="text-sm font-semibold text-ink"><span className="sr-only">To</span><input type="date" value={range.to} min={range.from} max={daysAgo(0)} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} className="rm-input !min-h-[40px] !py-1.5 text-sm" /></label>
          </div>
        </div>
        {metrics.error && p ? <Failed message={metrics.error} onRetry={metrics.reload} /> : null}
        {p ? <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{PERIOD.map(([k, l]) => <Tile key={k} label={l} value={p[k]} note={k === 'accepted' && p.bookings ? `${Math.round((100 * p.accepted) / p.bookings)}%` : ''} />)}</dl> : null}
      </section>
      {now.data ? <section aria-labelledby="total"><h2 id="total" className="rm-h2 mb-3">Right now</h2><dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[['active_members', 'Active members'], ['published_rides', 'Upcoming rides'], ['rides_in_progress', 'Rides in progress'], ['open_requests', 'Passengers waiting for a ride']].map(([k, l]) => <Tile key={k} label={l} value={total[k] ?? 0} />)}</dl></section>
        : now.error ? <Failed message={now.error} onRetry={now.reload} /> : null}
    </div>
  );
}

// 2. Geoapify usage ---------------------------------------------------------------------------------------------
export function RideGeoPanel() {
  const { loading, data, error, reload } = useLoad(getGeoUsage);
  if (loading) return <Skeleton n={2} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { limit = 0, days = [], paused = false } = data;
  const used = Number(days.find((d) => d.day === new Date().toISOString().slice(0, 10))?.credits ?? 0); // the quota day is UTC
  const share = limit ? Math.min(100, Math.round((100 * used) / limit)) : 0;
  const high = share >= 80;
  return (
    <div className="space-y-5">
      <Card title="Credits used today" action={high ? <Badge tone="red" icon={AlertTriangle}>Close to the limit</Badge> : <Badge tone="green">Normal</Badge>}>
        <p className="font-display text-3xl font-bold tabular-nums text-ink">{used.toLocaleString('en-IN')} <span className="font-sans text-base font-normal text-slate-600">of {limit.toLocaleString('en-IN')} credits ({share}%)</span></p>
        <div role="meter" aria-label="Credits used today" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full ${high ? 'bg-rose-700' : 'bg-ink'}`} style={{ width: `${share}%` }} /></div>
        <p className="mt-3 text-sm text-slate-700">{high ? 'Address search stops at the limit. ' : ''}The day starts again at 5:30 am IST. The limit is set below the free plan, so there is no bill.{paused ? ' Geoapify asked us to slow down for a moment.' : ''}</p>
      </Card>
      <Card title="Last 7 days">
        {days.length ? (
          <div role="region" aria-label="Map credits by day" tabIndex={0} className="overflow-x-auto"><table className="w-full min-w-[34rem] text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-slate-600">{['Day', 'Credits (estimate)', 'Answered from cache', 'Too many requests', 'Refused at limit', 'Errors'].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{days.map((d) => <tr key={d.day} className="border-b border-slate-100 tabular-nums">{['day', 'credits', 'cache_hits', 'limited', 'quota_refused', 'errors'].map((k) => <td key={k} className="py-2.5 pr-3">{d[k]}</td>)}</tr>)}</tbody>
          </table></div>
        ) : <p className="text-sm text-slate-600">No searches in the last 7 days.</p>}
      </Card>
    </div>
  );
}

// 3. Reviews ------------------------------------------------------------------------------------------------------
export function RideReviewsPanel() {
  const [state, load] = usePages(getRideAdminReviews);
  async function toggle(r) {
    const reason = await ask({ title: r.is_hidden ? 'Show this review again?' : 'Hide this review?', text: 'Hide a review only when it breaks the rules, not because it is bad.', input: { label: 'Reason', min: 3 }, confirm: r.is_hidden ? 'Show' : 'Hide review', danger: !r.is_hidden });
    if (reason) act(setRideReviewHidden(r.id, !r.is_hidden, reason), r.is_hidden ? 'Review shown' : 'Review hidden', load);
  }
  return (
    <Pages state={state} load={load} empty="No reviews yet.">
      {(r) => (
        <article key={r.id} className="rm-card p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-ink">{r.rating} of 5 stars {r.is_hidden ? <Badge>Hidden</Badge> : r.rating <= 2 ? <Badge tone="amber">Low</Badge> : null}</strong><span className="text-slate-600">{r.booking_reference} &middot; {formatRideTime(r.created_at)}</span></div>
          <p className="mt-2 whitespace-pre-wrap break-words text-ink">{r.comment || 'No comment'}</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-slate-600">{r.reviewer} about {r.reviewee}</span><Button small variant="secondary" onClick={() => toggle(r)}>{r.is_hidden ? 'Show again' : 'Hide'}</Button></div>
        </article>
      )}
    </Pages>
  );
}

// 4. States ----------------------------------------------------------------------------------------------------------
const TYPES = [['motorcycle', 'Motorcycles'], ['scooter', 'Scooters'], ['car', 'Cars']];
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export function RideStatesPanel() {
  const { loading, data, error, reload } = useLoad(getRideAdminOverview);
  const [form, setForm] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  if (loading) return <Skeleton n={2} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const regions = data.regions ?? [];
  // Every state of India, plus any other name saved earlier.
  const rows = [...INDIAN_STATES, ...regions.map((r) => r.state).filter((s) => !INDIAN_STATES.some((x) => same(x, s)))]
    .map((state) => ({ state, ...regions.find((r) => same(r.state, state)), name: state }));
  const openCount = rows.filter((r) => r.is_enabled).length;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const change = (states, r) => setForm({ states, enabled: r ? Boolean(r.is_enabled) : true, motorcycle: Boolean(r?.motorcycle_enabled), scooter: Boolean(r?.scooter_enabled), car: Boolean(r?.car_enabled), note: '' });
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    if (form.enabled && !TYPES.some(([t]) => form[t])) { toast.error('Choose at least one vehicle type.'); return; }
    setBusy(true);
    const { error: failed } = await setRideRegions(form);
    setBusy(false);
    if (failed) { toast.error(failed); return; }
    toast.success(form.states.length > 1 ? `${form.states.length} states saved` : 'State saved'); setForm(null); setPicked([]); reload();
  }
  const all = picked.length === rows.length;
  return (
    <div className="space-y-5">
      <Notice tone="amber" title="Get legal advice before you open a state">A ride can be published only when its start and its end are in open states. Private vehicles may not carry people for hire without a permit.</Notice>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700"><strong className="text-ink">{openCount} of {rows.length}</strong> states and territories are open.</p>
        <div className="flex flex-wrap gap-2">
          <Button small variant="secondary" onClick={() => setPicked(all ? [] : rows.map((r) => r.name))}>{all ? 'Clear selection' : 'Select all India'}</Button>
          <Button small disabled={!picked.length} onClick={() => change(picked)}>{picked.length ? `Change ${picked.length} selected` : 'Change selected'}</Button>
        </div>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <li key={r.name} className="rm-card flex items-center gap-3 p-4 text-sm">
            <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.name)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.name] : p.filter((x) => x !== r.name)))} className="h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1"><p className="font-semibold capitalize text-ink">{r.name}</p><p className="mt-0.5 text-slate-700">{r.is_enabled ? TYPES.filter(([t]) => r[`${t}_enabled`]).map(([, l]) => l).join(', ') || 'No vehicle types' : 'No rides start or end here'}</p></div>
            <div className="flex flex-col items-end gap-2"><Badge tone={r.is_enabled ? 'green' : 'grey'}>{r.is_enabled ? 'Open' : 'Closed'}</Badge><Button small variant="quiet" aria-label={`Edit ${r.name}`} onClick={() => change([r.name], r.updated_at ? r : null)}>Edit</Button></div>
          </li>
        ))}
      </ul>
      <Sheet open={Boolean(form)} title={form?.states.length === 1 ? form.states[0] : `Change ${form?.states.length ?? 0} states`} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={save} className="space-y-4">
            {form.states.length > 1 ? <p className="text-sm text-slate-700">These settings replace the current ones in all {form.states.length} selected states.</p> : null}
            <CheckRow checked={form.enabled} onChange={set('enabled')} label="Open for rides" />
            <fieldset className="grid gap-2"><legend className="mb-1.5 text-sm font-semibold text-ink">Vehicle types</legend>{TYPES.map(([t, l]) => <CheckRow key={t} checked={form[t]} onChange={set(t)} label={l} />)}</fieldset>
            <Field label="Legal basis or approval" hint="Who advised or approved this, and when? It is kept in the audit log."><textarea required minLength={10} rows={3} value={form.note} onChange={(e) => set('note')(e.target.value)} className="rm-input" /></Field>
            <Button type="submit" busy={busy} className="w-full">{form.states.length > 1 ? `Save ${form.states.length} states` : 'Save state'}</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}

// 5. Settings ---------------------------------------------------------------------------------------------------------
const FLAGS = [
  ['membership_enabled', 'New memberships', 'People can join RideMate.'], ['vehicle_registration_enabled', 'Vehicle registration', 'Members can add vehicles.'],
  ['public_rides_enabled', 'Offering and finding rides', 'Works only in open states.'], ['bookings_enabled', 'Seat bookings', 'Passengers can ask for a seat.'],
  ['chat_enabled', 'Chat', 'For confirmed bookings.'], ['live_location_enabled', 'Live location', 'The driver can share the position during a ride.'],
  ['college_rides_enabled', 'Communities', 'Rides only for one college or workplace.'], ['payments_enabled', 'Petrol and toll payments', 'Needs written legal advice first.'], ['maintenance_mode', 'Maintenance mode', 'Pauses all of RideMate.'],
  ['fraud_assistance_enabled', 'Fraud assistance', 'Members can ask for a voluntary payment of at most ₹1,000. Needs a budget and a procedure on record.'],
];
export function RideSettingsPanel() {
  const { loading, data, error, reload } = useLoad(getRideAdminOverview);
  const [rates, setRates] = useState(null);
  const [fee, setFee] = useState(null);
  if (loading) return <Skeleton n={3} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const { flags = {} } = data;
  async function toggle(flag, label, on) {
    const note = await ask({ title: `${on ? 'Turn on' : 'Turn off'} ${label.toLowerCase()}?`, text: 'This changes the live website for everyone.', input: { label: 'Who approved this, and why?', min: 10 }, confirm: on ? 'Turn on' : 'Turn off', danger: true });
    if (note) act(setRideFeatureFlag(flag, on, note), 'Setting saved', reload);
  }
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <Card title="What is switched on">
        <ul className="divide-y divide-slate-100">
          {FLAGS.map(([f, l, text]) => {
            const on = Boolean(flags[f]);
            return (
              <li key={f} className="flex items-center justify-between gap-4 py-3 text-sm"><span><span className="block font-semibold text-ink">{l}</span><span className="text-slate-600">{text}</span></span>
                <button type="button" role="switch" aria-checked={on} aria-label={l} onClick={() => toggle(f, l, !on)} className="flex min-h-[44px] shrink-0 items-center gap-2 font-semibold text-ink"><span className="w-6 text-right">{on ? 'On' : 'Off'}</span><span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${on ? 'justify-end bg-emerald-700' : 'justify-start bg-slate-400'}`}><span className="h-5 w-5 rounded-full bg-white" /></span></button>
              </li>
            );
          })}
        </ul>
      </Card>
      <div className="grid gap-5">
      <Card title="Petrol and toll limit" text="The most a driver may ask per km, divided by everyone in the vehicle." action={<Button small variant="secondary" onClick={() => setRates({ car: (flags.car_paise_per_km ?? 0) / 100, bike: (flags.two_wheeler_paise_per_km ?? 0) / 100, note: '' })}>Change</Button>}>
        <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-600">Cars</dt><dd className="font-display text-xl font-bold text-ink">{rupees(flags.car_paise_per_km)}</dd></div><div><dt className="text-slate-600">Two-wheelers</dt><dd className="font-display text-xl font-bold text-ink">{rupees(flags.two_wheeler_paise_per_km)}</dd></div></dl>
        <Notice tone="amber" className="mt-4">Get written legal advice before you switch on payments. Private vehicles cannot carry people for hire without a permit.</Notice>
      </Card>
      <Card title="Platform fee" text="Passengers pay this to YatraSetu on top of the driver's share. A change applies to rides published afterwards." action={<Button small variant="secondary" onClick={() => setFee({ car: Number(flags.car_fee_percent ?? 0), bike: Number(flags.two_wheeler_fee_percent ?? 0), transaction: (flags.transaction_fee_paise ?? 0) / 100, note: '' })}>Change fee</Button>}>
        <dl className="grid grid-cols-3 gap-3 text-sm">{[['Cars', `${Number(flags.car_fee_percent ?? 0)}%`], ['Two-wheelers', `${Number(flags.two_wheeler_fee_percent ?? 0)}%`], ['Transaction fee', rupees(flags.transaction_fee_paise)]].map(([l, v]) => <div key={l}><dt className="text-slate-600">{l}</dt><dd className="font-display text-xl font-bold text-ink">{v}</dd></div>)}</dl>
        <p className="mt-3 text-sm text-slate-600">{flags.payments_enabled ? 'The transaction fee is charged once per booking. Razorpay takes its own charge out of what you receive.' : 'Nothing is charged while petrol and toll payments are off.'}</p>
      </Card>
      </div>
      <RideAdminCleanup />
      <Sheet open={Boolean(fee)} title="Change the platform fee" onClose={() => setFee(null)}>
        {fee ? (
          <form onSubmit={async (e) => { e.preventDefault(); const next = fee; setFee(null); act(setPlatformFee(Number(next.car), Number(next.bike), Number(next.transaction), next.note), 'Fee saved', reload); }} className="space-y-4">
            <Field label="Cars (% of the share)"><input required type="number" min="0" max="30" step="0.1" value={fee.car} onChange={(e) => setFee({ ...fee, car: e.target.value })} className="rm-input" /></Field>
            <Field label="Two-wheelers (% of the share)"><input required type="number" min="0" max="30" step="0.1" value={fee.bike} onChange={(e) => setFee({ ...fee, bike: e.target.value })} className="rm-input" /></Field>
            <Field label="Transaction fee per booking (₹)"><input required type="number" min="0" max="20" step="0.5" value={fee.transaction} onChange={(e) => setFee({ ...fee, transaction: e.target.value })} className="rm-input" /></Field>
            <Field label="Who approved this, and why?"><textarea required minLength={10} rows={3} value={fee.note} onChange={(e) => setFee({ ...fee, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save fee</Button>
          </form>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(rates)} title="Change the limit" onClose={() => setRates(null)}>
        {rates ? (
          <form onSubmit={async (e) => { e.preventDefault(); const next = rates; setRates(null); act(setContributionRates(Number(next.car), Number(next.bike), next.note), 'Limit saved', reload); }} className="space-y-4">
            <Field label="Running cost per km for a car (₹)" hint="Petrol and toll only"><input required type="number" min="0" step="0.01" value={rates.car} onChange={(e) => setRates({ ...rates, car: e.target.value })} className="rm-input" /></Field>
            <Field label="Running cost per km for a two-wheeler (₹)"><input required type="number" min="0" step="0.01" value={rates.bike} onChange={(e) => setRates({ ...rates, bike: e.target.value })} className="rm-input" /></Field>
            <Field label="How did you work this out?"><textarea required minLength={5} rows={3} value={rates.note} onChange={(e) => setRates({ ...rates, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save limit</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}

// 6. Payments ---------------------------------------------------------------------------------------------------------
const PAYMENT_STATES = [
  ['', 'Needs action'], ['payout_due', 'Send to driver'], ['refund_due', 'Refund to passenger'], ['on_hold', 'No-show to decide'],
  ['paid', 'Paid, ride not finished'], ['payout_done', 'Sent to driver'], ['refunded', 'Refunded'],
];
export function RidePaymentsPanel() {
  const [filter, setFilter] = useState('');
  const { loading, data, error, reload } = useLoad(useCallback(() => getRideAdminPayments(filter), [filter]));

  async function paidOut(p) {
    const utr = await ask({ title: `Record the payout of ${rupees(p.payable_paise)}`, text: `Only after you have sent ${rupees(p.payable_paise)} to ${p.payout_upi} (${p.payout_name}).`, input: { label: 'UTR of the UPI payment', min: 6, max: 40 }, confirm: 'Record payout' });
    if (utr) act(markRidePayoutDone(p, utr), 'Payout recorded', reload);
  }
  async function resolve(p, to) {
    const refund = to === 'refund_due';
    const note = await ask({ title: refund ? 'Refund the passenger?' : 'Pay the driver?', input: { label: refund ? 'Why should the passenger be refunded?' : 'Why should the driver be paid?', min: 5 }, confirm: refund ? 'Refund passenger' : 'Pay driver', danger: refund });
    if (note) act(resolveRidePayment(p.id, to, note), 'Payment updated', reload);
  }
  async function checkRefund(p) {
    const { data: r, error: failed } = await syncRideRefund(p.id);
    if (failed) { toast.error(failed); return; }
    if (r.refunded_paise >= p.amount_paise) toast.success('Refund confirmed by Razorpay');
    else toast(`Razorpay shows ${rupees(r.refunded_paise)} refunded so far.`);
    reload();
  }
  return (
    <div className="space-y-4">
      <Field label="Show" className="max-w-xs"><select value={filter} onChange={(e) => setFilter(e.target.value)} className="rm-input">{PAYMENT_STATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <p className="text-sm text-slate-600">Pay drivers with the UPI button: on a phone it opens your UPI app with the amount filled in. Then record the UTR here. Make refunds in the Razorpay Dashboard; they appear here within 5 minutes. The oldest 30 are shown.</p>
      {loading ? <Skeleton n={2} /> : error ? <Failed message={error} onRetry={reload} /> : !data.length ? <Empty title="No payments here." /> : data.map((p) => (
        <article key={p.id} className="rm-card p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-base text-ink">{PAYMENT_STATES.find(([k]) => k === p.state)?.[1] ?? p.state}: {rupees(p.payable_paise)}</strong><span className="text-slate-600">{p.booking_reference} &middot; {formatRideTime(p.departure_at)}</span></div>
          <p className="mt-2 text-slate-700">Passenger {p.passenger} &middot; Driver {p.driver}{p.driver_phone ? ` (${p.driver_phone})` : ''}</p>
          {p.fee_paise ? <p className="text-slate-700">Passenger paid {rupees(p.amount_paise)}, including {rupees(p.fee_paise)} fees for YatraSetu</p> : null}
          <p className="text-slate-700">Driver UPI <strong>{p.payout_upi || 'not added'}</strong>{p.payout_name ? `, ${p.payout_name}` : ''}</p>
          <p className="break-words text-slate-600">Razorpay payment {p.gateway_payment_id}{p.refunded_paise ? `, ${rupees(p.refunded_paise)} refunded` : ''}{p.payout_utr ? `, UTR ${p.payout_utr}` : ''}</p>
          {p.status_reason ? <p className="text-slate-600">Reason: {p.status_reason}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {p.state === 'payout_due' && p.payout_upi ? (
              <>
                <Button small variant="dark" href={upiPayLink(p)}>Pay {rupees(p.payable_paise)} by UPI</Button>
                <Button small variant="secondary" onClick={() => navigator.clipboard.writeText(p.payout_upi).then(() => toast.success('UPI ID copied'), () => toast.error('Could not copy'))}>Copy UPI ID</Button>
                <Button small variant="secondary" onClick={() => paidOut(p)}>Record payout</Button>
              </>
            ) : null}
            {p.state === 'on_hold' ? <Button small variant="dark" onClick={() => resolve(p, 'payout_due')}>Pay driver</Button> : null}
            {['on_hold', 'payout_due'].includes(p.state) ? <Button small variant="secondary" className="!text-rose-700" onClick={() => resolve(p, 'refund_due')}>Refund passenger</Button> : null}
            {p.state === 'refund_due' ? <Button small variant="secondary" onClick={() => checkRefund(p)}>Check refund in Razorpay</Button> : null}
          </div>
        </article>
      ))}
    </div>
  );
}

// 7. Safety reports ------------------------------------------------------------------------------------------------------
// Emergencies come first (the database sorts them), then threats and driving, then the rest.
const HIGH = ['accident', 'threats', 'harassment', 'theft', 'unsafe_driving', 'wrong_vehicle', 'fraud', 'fake_documents', 'fake_profile'];
const priority = (c) => (c === 'sos' ? ['Urgent', 'red', 0] : HIGH.includes(c) ? ['High', 'red', 1] : ['review', 'other', 'lost_belongings'].includes(c) ? ['Low', 'grey', 3] : ['Normal', 'amber', 2]);
const REPORT_STATUS = { OPEN: ['New', 'amber'], IN_REVIEW: ['In review', 'blue'], RESOLVED: ['Resolved', 'green'], DISMISSED: ['No action', 'grey'] };
const rank = (r) => (priority(r.category)[2]) + (['OPEN', 'IN_REVIEW'].includes(r.status) ? 0 : 10);
const RESULTS = { '': 'Keep the result', COMPLETED: 'Completed', NO_SHOW: 'Passenger did not come', CANCELLED_BY_DRIVER: 'Cancelled by the driver', CANCELLED_BY_PASSENGER: 'Cancelled by the passenger' };
const reportName = (r) => (r.category === 'dispute' ? 'Does not agree with the result' : REPORT_CATEGORIES[r.category]?.replace(' (call 112 first)', '') ?? r.category);
export function Evidence({ files = [] }) {
  if (!files.length) return null;
  async function show(f) {
    const tab = window.open('', '_blank'); // opened by the click itself, or the browser blocks it
    const { data, error } = await openRideEvidence(f.id);
    if (error) { tab?.close(); toast.error(error); } else if (tab) { tab.opener = null; tab.location = data.signed_url; }
  }
  return <div className="mt-3 flex flex-wrap gap-2">{files.map((f, i) => <Button key={f.id} small variant="secondary" onClick={() => show(f)}>{f.mime_type === 'application/pdf' ? 'PDF' : 'Photo'} {i + 1}</Button>)}</div>;
}
const due = (r) => (r.status === 'OPEN' && !r.acknowledged_at ? ['Confirm by', r.acknowledge_by] : ['Decide by', r.decide_by]);
export function RideReportsPanel({ onMember }) {
  const [closing, setClosing] = useState(null);
  const [now] = useState(() => Date.now());
  const [deciding, setDeciding] = useState(null);
  const [openOnly, setOpenOnly] = useState(true);
  const [state, load] = usePages(useCallback((offset) => getRideAdminReports(openOnly, offset), [openOnly]));

  const close = (r, status) => setClosing({ report: r, status, note: '', outcome: '' });
  const sorted = { ...state, rows: [...state.rows].sort((a, b) => rank(a) - rank(b)) };
  return (
    <div className="space-y-4">
      <CheckRow checked={openOnly} onChange={setOpenOnly} label="Open reports only" className="max-w-xs bg-white" />
      <Pages state={sorted} load={load} empty="No reports.">
        {(r) => (
          <article key={r.id} className={`rm-card p-4 text-sm ${r.category === 'sos' ? '!border-rose-300' : ''}`}>
            <div className="flex flex-wrap items-center gap-2"><Badge tone={priority(r.category)[1]} icon={r.category === 'sos' ? ShieldAlert : null}>{priority(r.category)[0]}</Badge><strong className="text-base text-ink">{reportName(r)}</strong><Badge tone={REPORT_STATUS[r.status]?.[1]}>{REPORT_STATUS[r.status]?.[0]}</Badge><span className="ml-auto text-slate-600">{r.report_reference} &middot; {formatAgo(r.created_at)}</span></div>
            <p className="mt-3 whitespace-pre-wrap break-words text-ink">{r.details}</p>
            <p className="mt-2 text-slate-600">From {r.reporter}{r.reported ? ` about ${r.reported}` : ''}{r.booking_reference ? `, booking ${r.booking_reference}` : ''}{r.category === 'dispute' && r.booking_status ? `, now “${BOOKING_STATUS[r.booking_status]?.label ?? r.booking_status}”` : ''}</p>
            <Evidence files={r.evidence} />
            {['OPEN', 'IN_REVIEW'].includes(r.status) && r.decide_by ? <p className={`mt-2 font-semibold ${new Date(due(r)[1]) < now ? 'text-rose-700' : 'text-slate-700'}`}>{due(r)[0]} {formatRideTime(due(r)[1])}{new Date(due(r)[1]) < now ? ', late' : ''}</p> : null}
            {r.resolution_note ? <p className="mt-1 text-slate-600">Note: {r.resolution_note}</p> : null}{r.outcome ? <p className="mt-1 text-slate-600">Answer: {r.outcome}</p> : null}
            {['OPEN', 'IN_REVIEW'].includes(r.status) ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === 'OPEN' ? <Button small onClick={() => act(updateRideReport(r.id, 'IN_REVIEW', ''), 'Report updated', load)}>Start review</Button> : null}
                {r.category === 'dispute' ? <Button small variant={r.status === 'OPEN' ? 'secondary' : 'dark'} onClick={() => setDeciding({ report: r, result: '', note: '' })}>Decide</Button> : (
                  <><Button small variant={r.status === 'OPEN' ? 'secondary' : 'dark'} onClick={() => close(r, 'RESOLVED')}>Resolve</Button><Button small variant="secondary" onClick={() => close(r, 'DISMISSED')}>No action needed</Button></>
                )}
                {r.reported_id ? <Button small variant="quiet" onClick={() => onMember?.(r.reported_id)}>Open {r.reported}</Button> : null}
                {r.reporter_id ? <Button small variant="quiet" onClick={() => onMember?.(r.reporter_id)}>Open {r.reporter}</Button> : null}
              </div>
            ) : null}
          </article>
        )}
      </Pages>
      <Sheet open={Boolean(closing)} title={closing?.status === 'RESOLVED' ? 'Close this complaint' : 'No action needed'} onClose={() => setClosing(null)}>
        {closing ? (
          <form onSubmit={(e) => { e.preventDefault(); const c = closing; setClosing(null); act(updateRideReport(c.report.id, c.status, c.note, c.outcome), 'The person was told', load); }} className="space-y-4 text-sm">
            <Field label="Answer to the person who complained" hint="Do not name others or give their details."><textarea required minLength={10} maxLength={1000} rows={3} value={closing.outcome} onChange={(e) => setClosing({ ...closing, outcome: e.target.value })} className="rm-input" /></Field>
            <Field label={closing.status === 'RESOLVED' ? 'What was done?' : 'Why is no action needed?'} hint="Only reviewers read this."><textarea required minLength={5} maxLength={300} rows={2} value={closing.note} onChange={(e) => setClosing({ ...closing, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save</Button>
          </form>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(deciding)} title="Decide this booking" onClose={() => setDeciding(null)}>
        {deciding ? (
          <form onSubmit={(e) => { e.preventDefault(); const d = deciding; setDeciding(null); act(resolveRideDispute(d.report.id, d.result, d.note), 'Both people were told', load); }} className="space-y-4 text-sm">
            <p className="text-slate-700">Ask both people first. Booking {deciding.report.booking_reference} is now “{BOOKING_STATUS[deciding.report.booking_status]?.label}”.</p>
            <Field label="Right result"><select value={deciding.result} onChange={(e) => setDeciding({ ...deciding, result: e.target.value })} className="rm-input">{Object.entries(RESULTS).filter(([k]) => k !== deciding.report.booking_status).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="How did you find out?" hint="Kept in the audit log. The two people do not see it."><textarea required minLength={5} maxLength={300} rows={3} value={deciding.note} onChange={(e) => setDeciding({ ...deciding, note: e.target.value })} className="rm-input" /></Field>
            <Button type="submit" className="w-full">Save decision</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
