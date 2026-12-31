import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import RideStatusBadge from './RideStatusBadge';
import {
  adminCancelRide, confirmRideMemberPhone, getGeoUsage, getRideAdminOverview, getRideAdminReports, getRideAdminReviews, getRideAdminRides, setRideFeatureFlag, setRideRegion,
  setRideReviewHidden, updateRideReport,
} from '../../services/rideBookingService';
import { getRideAdminPayments, markRidePayoutDone, resolveRidePayment, rupees, setContributionRates, syncRideRefund } from '../../services/ridePaymentService';
import { suspendRideMember } from '../../services/rideVerificationService';
import { formatRideTime } from '../../utils/rideFormat';

const FLAGS = [
  ['membership_enabled', 'New memberships'],
  ['vehicle_registration_enabled', 'Vehicle registration'],
  ['public_rides_enabled', 'Offering and finding rides'],
  ['bookings_enabled', 'Seat bookings'],
  ['chat_enabled', 'Chat'],
  ['live_location_enabled', 'Live location'],
  ['payments_enabled', 'Petrol and toll payments'],
  ['maintenance_mode', 'Maintenance mode (pauses RideMate)'],
];
const METRICS = [
  ['active_members', 'Active members'], ['published_rides', 'Upcoming rides'], ['rides_in_progress', 'Rides in progress'], ['completed_rides', 'Completed rides'],
  ['cancelled_rides', 'Cancelled rides'], ['bookings', 'Bookings'], ['open_reports', 'Open reports'],
  ['open_requests', 'Passengers waiting for a ride'], ['bookings_30d', 'Bookings, last 30 days'], ['accepted_percent_30d', 'Accepted, last 30 days (%)'],
];

async function act(promise, message, reload) {
  const { error } = await promise;
  if (error) toast.error(error);
  else { toast.success(message); reload(); }
}

function useLoad(fetcher) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const load = useCallback(async () => {
    const { data, error } = await fetcher();
    setState({ loading: false, data, error: error || '' });
  }, [fetcher]);
  useEffect(() => { load(); }, [load]);
  return [state, load];
}

function Shell({ state, children }) {
  if (state.loading) return <div className="skeleton h-40 rounded-2xl" />;
  if (state.error) return <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-800">{state.error}</p>;
  return children;
}

function GeoUsage() {
  const [state] = useLoad(getGeoUsage);
  const { limit = 0, days = [], paused = false } = state.data ?? {};
  const today = new Date().toISOString().slice(0, 10);
  const used = Number(days.find((d) => d.day === today)?.credits ?? 0);
  const high = limit > 0 && used >= limit * 0.8;
  return (
    <section className="card-surface p-5 lg:col-span-2">
      <h2 className="font-bold text-ink">Address search and maps</h2>
      <Shell state={state}>
        <p className={`mt-2 text-sm font-semibold ${high ? 'text-rose-800' : 'text-slate-700'}`}>
          {used} of {limit} credits used today{high ? '. Address search stops at the limit and starts again at 5:30 am IST.' : ''}{paused ? ' Geoapify asked us to slow down for a moment.' : ''}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs text-slate-600">{['Day', 'Credits (estimate)', 'From cache', 'Too many requests', 'Refused at limit', 'Errors'].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {days.map((d) => <tr key={d.day} className="border-b border-slate-100">{[d.day, d.credits, d.cache_hits, d.limited, d.quota_refused, d.errors].map((v, i) => <td key={['day', 'credits', 'hits', 'limited', 'quota', 'errors'][i]} className="py-2 pr-3">{v}</td>)}</tr>)}
            </tbody>
          </table>
          {days.length === 0 ? <p className="py-3 text-sm text-slate-600">No searches in the last 7 days.</p> : null}
        </div>
      </Shell>
    </section>
  );
}

export function RideReviewsPanel() {
  const [state, load] = useLoad(getRideAdminReviews);
  function toggle(r) {
    const reason = window.prompt(r.is_hidden ? 'Why should this review be shown again?' : 'Why should this review be hidden?');
    if (reason) act(setRideReviewHidden(r.id, !r.is_hidden, reason), r.is_hidden ? 'Review shown' : 'Review hidden', load);
  }
  return (
    <Shell state={state}>
      {(state.data ?? []).length === 0 ? <p className="card-surface p-6 text-sm text-slate-600">No reviews yet.</p> : state.data.map((r) => (
        <article key={r.id} className="card-surface mb-3 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{r.rating} of 5{r.is_hidden ? ' (hidden)' : ''}</strong><span className="text-slate-600">{r.booking_reference} &middot; {formatRideTime(r.created_at)}</span></div>
          <p className="mt-2 whitespace-pre-wrap break-words">{r.comment || 'No comment'}</p>
          <p className="mt-1 text-slate-600">{r.reviewer} about {r.reviewee}</p>
          <button type="button" onClick={() => toggle(r)} className="mt-2 text-xs font-bold text-ink underline">{r.is_hidden ? 'Show again' : 'Hide'}</button>
        </article>
      ))}
    </Shell>
  );
}

export function RideSettingsPanel() {
  const [state, load] = useLoad(getRideAdminOverview);
  const [region, setRegion] = useState({ state: '', enabled: false, motorcycle: false, scooter: false, car: false, note: '' });
  const d = state.data;

  function toggle(flag, label, on) {
    const note = window.prompt(`${on ? 'Turn on' : 'Turn off'} "${label}". Who approved this, and why?`);
    if (note) act(setRideFeatureFlag(flag, on, note), 'Setting saved', load);
  }
  function changeRates() {
    const car = window.prompt('Running cost per km for a car, petrol and toll (₹):', String((d?.flags?.car_paise_per_km ?? 0) / 100));
    const bike = car && window.prompt('Running cost per km for a two-wheeler (₹):', String((d?.flags?.two_wheeler_paise_per_km ?? 0) / 100));
    const note = bike && window.prompt('How did you work this out?');
    if (note) act(setContributionRates(Number(car), Number(bike), note), 'Limit saved', load);
  }
  function confirmPhone(m) {
    const note = window.prompt(`How did you check that ${m.phone || 'the number'} belongs to ${m.display_name}?`);
    if (note) act(confirmRideMemberPhone(m.user_id, note), 'Phone confirmed', load);
  }
  function saveRegion(e) {
    e.preventDefault();
    act(setRideRegion(region), 'State saved', load);
  }

  return (
    <Shell state={state}>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {METRICS.map(([k, l]) => <div key={k} className="card-surface p-4"><div className="text-xs font-semibold text-slate-600">{l}</div><div className="mt-1 text-2xl font-bold text-ink">{d?.metrics?.[k] ?? 0}</div></div>)}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card-surface p-5">
            <h2 className="font-bold text-ink">What is switched on</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {FLAGS.map(([f, l]) => {
                const on = Boolean(d?.flags?.[f]);
                return (
                  <li key={f} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span>{l}</span>
                    <button type="button" role="switch" aria-checked={on} aria-label={l} onClick={() => toggle(f, l, !on)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>{on ? 'On' : 'Off'}</button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
              <p>Get written legal advice before you switch on petrol and toll payments. Private vehicles cannot carry people for hire without a permit.</p>
              <p className="mt-2">Limit used now: cars {rupees(d?.flags?.car_paise_per_km)} per km, two-wheelers {rupees(d?.flags?.two_wheeler_paise_per_km)} per km, divided by everyone in the vehicle. <button type="button" onClick={changeRates} className="font-bold underline">Change</button></p>
            </div>
          </section>
          <section className="card-surface p-5">
            <h2 className="font-bold text-ink">Phone numbers to confirm ({d?.phone_pending?.length ?? 0})</h2>
            <p className="mt-1 text-xs text-slate-600">Call the member and check who they are. Members cannot ride until this is done.</p>
            <ul className="mt-3 space-y-2 text-sm">
              {(d?.phone_pending ?? []).map((m) => (
                <li key={m.user_id} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
                  <span>{m.display_name}<br /><span className="text-slate-600">{m.phone || 'No number on profile'}</span></span>
                  {m.phone ? <button type="button" onClick={() => confirmPhone(m)} className="text-xs font-bold text-emerald-800">Confirm</button> : null}
                </li>
              ))}
            </ul>
          </section>
          <section className="card-surface p-5 lg:col-span-2">
            <h2 className="font-bold text-ink">States and vehicle types</h2>
            <p className="mt-1 text-xs text-slate-600">Rides can be published only where both the start and end state are open. Get legal advice before you open a state.</p>
            <ul className="mt-3 space-y-2 text-sm">
              {(d?.regions ?? []).map((r) => (
                <li key={r.state} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="font-semibold capitalize">{r.state}</span>
                  <span>{r.is_enabled ? ['motorcycle', 'scooter', 'car'].filter((t) => r[`${t}_enabled`]).join(', ') || 'no vehicle types' : 'Closed'}</span>
                  <button type="button" className="text-xs font-bold text-ink underline" onClick={() => setRegion({ state: r.state, enabled: r.is_enabled, motorcycle: r.motorcycle_enabled, scooter: r.scooter_enabled, car: r.car_enabled, note: '' })}>Edit</button>
                </li>
              ))}
            </ul>
            <form onSubmit={saveRegion} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
              <label className="font-semibold">State<input required value={region.state} onChange={(e) => setRegion({ ...region, state: e.target.value })} className="field-input mt-1" /></label>
              {[['enabled', 'Open'], ['motorcycle', 'Motorcycles'], ['scooter', 'Scooters'], ['car', 'Cars']].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 py-2.5"><input type="checkbox" checked={region[k]} onChange={(e) => setRegion({ ...region, [k]: e.target.checked })} />{l}</label>
              ))}
              <label className="min-w-[14rem] flex-1 font-semibold">Legal basis or approval<input required minLength={10} value={region.note} onChange={(e) => setRegion({ ...region, note: e.target.value })} className="field-input mt-1" /></label>
              <button type="submit" className="btn-primary">Save state</button>
            </form>
          </section>
          <GeoUsage />
        </div>
      </div>
    </Shell>
  );
}

export function RideOperationsPanel() {
  const [filter, setFilter] = useState({ status: '', search: '' });
  const [query, setQuery] = useState(filter);
  const fetcher = useCallback(() => getRideAdminRides(query), [query]);
  const [state, load] = useLoad(fetcher);

  function cancel(r) {
    const reason = window.prompt(`Cancel ${r.ride_reference}? The driver and passengers will be told. Reason:`);
    if (reason) act(adminCancelRide(r.id, reason), 'Ride cancelled', load);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); setQuery({ ...filter }); }} className="flex flex-wrap items-end gap-3 text-sm">
        <label className="font-semibold">Status
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} className="field-input mt-1">
            <option value="">All</option>
            {['DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
          </select>
        </label>
        <label className="font-semibold">Ride or booking reference<input value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} className="field-input mt-1" /></label>
        <button type="submit" className="btn-primary">Search</button>
      </form>
      <Shell state={state}>
        {(state.data ?? []).length === 0 ? <p className="card-surface p-6 text-sm text-slate-600">No rides found.</p> : state.data.map((r) => (
          <div key={r.id} className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div><span className="font-mono">{r.ride_reference}</span> &middot; <strong>{r.pickup_name} &rarr; {r.destination_name}</strong><br /><span className="text-slate-600">{formatRideTime(r.departure_at)} &middot; {r.driver} &middot; {r.reserved_seats}/{r.seats_offered} seats</span></div>
            <div className="flex items-center gap-3">
              <RideStatusBadge status={r.status} />
              {['PUBLISHED', 'FULL'].includes(r.status) ? <button type="button" onClick={() => cancel(r)} className="text-xs font-bold text-rose-700">Cancel</button> : null}
            </div>
          </div>
        ))}
      </Shell>
    </div>
  );
}

const PAYMENT_STATES = [
  ['', 'Needs action'], ['payout_due', 'Send to driver'], ['refund_due', 'Refund to passenger'], ['on_hold', 'No-show to decide'],
  ['paid', 'Paid, ride not finished'], ['payout_done', 'Sent to driver'], ['refunded', 'Refunded'],
];

export function RidePaymentsPanel() {
  const [filter, setFilter] = useState('');
  const fetcher = useCallback(() => getRideAdminPayments(filter), [filter]);
  const [state, load] = useLoad(fetcher);

  function paidOut(p) {
    const utr = window.prompt(`Only after you have sent ${rupees(p.payable_paise)} to ${p.payout_upi} (${p.payout_name}): enter the UTR.`);
    if (utr) act(markRidePayoutDone(p, utr), 'Payout recorded', load);
  }
  function resolve(p, to) {
    const note = window.prompt(to === 'refund_due' ? 'Why should the passenger be refunded?' : 'Why should the driver be paid?');
    if (note) act(resolveRidePayment(p.id, to, note), 'Payment updated', load);
  }
  async function checkRefund(p) {
    const { data, error } = await syncRideRefund(p.id);
    if (error) { toast.error(error); return; }
    if (data.refunded_paise >= p.amount_paise) toast.success('Refund confirmed by Razorpay');
    else toast(`Razorpay shows ${rupees(data.refunded_paise)} refunded so far.`);
    load();
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-semibold">Show
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="field-input mt-1 max-w-xs">
          {PAYMENT_STATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <p className="text-xs text-slate-600">YatraSetu does not move money from here. Send payouts from your UPI app and make refunds in the Razorpay Dashboard. Oldest 30 are shown.</p>
      <Shell state={state}>
        {(state.data ?? []).length === 0 ? <p className="card-surface p-6 text-sm text-slate-600">No payments here.</p> : state.data.map((p) => (
          <article key={p.id} className="card-surface p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{PAYMENT_STATES.find(([k]) => k === p.state)?.[1] ?? p.state}: {rupees(p.payable_paise)}</strong>
              <span className="font-mono text-slate-600">{p.booking_reference} &middot; {formatRideTime(p.departure_at)}</span>
            </div>
            <p className="mt-2 text-slate-700">Passenger {p.passenger} &middot; Driver {p.driver}{p.driver_phone ? ` (${p.driver_phone})` : ''}</p>
            <p className="text-slate-700">Driver UPI <span className="font-mono">{p.payout_upi || 'not added'}</span>{p.payout_name ? ` · ${p.payout_name}` : ''}</p>
            <p className="text-slate-600">Razorpay payment <span className="font-mono">{p.gateway_payment_id}</span>{p.refunded_paise ? ` · ${rupees(p.refunded_paise)} refunded` : ''}{p.payout_utr ? ` · UTR ${p.payout_utr}` : ''}</p>
            {p.status_reason ? <p className="text-slate-600">Reason: {p.status_reason}</p> : null}
            <div className="mt-3 flex flex-wrap gap-4 text-xs font-bold">
              {p.state === 'payout_due' && p.payout_upi ? <button type="button" className="text-emerald-800" onClick={() => paidOut(p)}>Record payout</button> : null}
              {p.state === 'on_hold' ? <button type="button" className="text-emerald-800" onClick={() => resolve(p, 'payout_due')}>Pay driver</button> : null}
              {['on_hold', 'payout_due'].includes(p.state) ? <button type="button" className="text-rose-700" onClick={() => resolve(p, 'refund_due')}>Refund passenger</button> : null}
              {p.state === 'refund_due' ? <button type="button" onClick={() => checkRefund(p)}>Check refund in Razorpay</button> : null}
            </div>
          </article>
        ))}
      </Shell>
    </div>
  );
}

export function RideReportsPanel() {
  const [openOnly, setOpenOnly] = useState(true);
  const fetcher = useCallback(() => getRideAdminReports(openOnly), [openOnly]);
  const [state, load] = useLoad(fetcher);

  function close(r, status) {
    const note = window.prompt(status === 'RESOLVED' ? 'What was done?' : 'Why is no action needed?');
    if (note) act(updateRideReport(r.id, status, note), 'Report updated', load);
  }
  function suspend(r) {
    const reason = window.prompt(`Suspend ${r.reported}? Reason:`);
    if (reason) act(suspendRideMember(r.reported_id, reason), 'Member suspended', load);
  }

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open reports only</label>
      <Shell state={state}>
        {(state.data ?? []).length === 0 ? <p className="card-surface p-6 text-sm text-slate-600">No reports.</p> : state.data.map((r) => (
          <article key={r.id} className={`card-surface p-4 text-sm ${r.category === 'sos' ? 'border-l-4 border-l-rose-700' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><strong className="capitalize">{r.category === 'sos' ? 'Emergency' : r.category.replaceAll('_', ' ')}</strong><span className="font-mono text-slate-600">{r.report_reference} &middot; {formatRideTime(r.created_at)}</span></div>
            <p className="mt-2 whitespace-pre-wrap break-words">{r.details}</p>
            <p className="mt-2 text-slate-600">From {r.reporter}{r.reported ? ` about ${r.reported}` : ''}{r.booking_reference ? ` · ${r.booking_reference}` : ''} &middot; {r.status.replace('_', ' ').toLowerCase()}</p>
            {r.resolution_note ? <p className="mt-1 text-slate-600">Note: {r.resolution_note}</p> : null}
            {['OPEN', 'IN_REVIEW'].includes(r.status) ? (
              <div className="mt-3 flex flex-wrap gap-4 text-xs font-bold">
                {r.status === 'OPEN' ? <button type="button" onClick={() => act(updateRideReport(r.id, 'IN_REVIEW', ''), 'Report updated', load)}>Start review</button> : null}
                <button type="button" className="text-emerald-800" onClick={() => close(r, 'RESOLVED')}>Resolve</button>
                <button type="button" onClick={() => close(r, 'DISMISSED')}>No action needed</button>
                {r.reported_id ? <button type="button" className="text-rose-700" onClick={() => suspend(r)}>Suspend member</button> : null}
              </div>
            ) : null}
          </article>
        ))}
      </Shell>
    </div>
  );
}
