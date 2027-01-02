import { useCallback, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import toast from 'react-hot-toast';
import RideStatusBadge from './RideStatusBadge';
import { Badge, Button, Empty, Failed, Field, Skeleton, ask } from './ui';
import { adminCancelRide, getRideAdminList } from '../../services/rideBookingService';
import { formatDocCategory } from '../../services/rideDocumentService';
import { getRideReviewQueue, resolveRidePlateConflict } from '../../services/rideVerificationService';
import { BOOKING_STATUS, RIDE_STATUS, VEHICLE_LABELS, formatAgo, formatDay, formatRideTime } from '../../utils/rideFormat';
import { formatRegistrationNumber } from '../../utils/rideOffer';
import { ITEMS } from '../../utils/rideOnboarding';
import { MEMBER_CATEGORY } from './RideDetailsForm';

const REVIEW = { pending: ['amber', 'Waiting'], under_review: ['blue', 'Being checked'], resubmission_required: ['red', 'Sent back'], approved: ['green', 'Approved'], active: ['green', 'Active'], rejected: ['red', 'Not approved'], suspended: ['red', 'Suspended'], expired: ['red', 'Expired'], replaced: ['grey', 'Replaced'], deactivated: ['grey', 'Left'] };
export function ReviewBadge({ status }) { return <Badge tone={REVIEW[status]?.[0]}>{REVIEW[status]?.[1] ?? status}</Badge>; }
const said = (list) => list.map((s) => [s, REVIEW[s][1]]);
const trip = (r) => `${r.pickup_name} to ${r.destination_name}`;
export const sayAction = (a) => { const t = String(a || '').replaceAll('_', ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

const DAY = 86400000;
const waited = (iso) => { const late = Date.now() - new Date(iso) > 2 * DAY; return <span className={late ? 'font-semibold text-rose-700' : ''}>{formatAgo(iso)}</span>; };
// status: [value, label]. row: what the reviewer sees; each cell is [column title, content].
const KINDS = {
  members: {
    search: 'Name or phone', status: said(['pending', 'active', 'rejected', 'suspended', 'deactivated']), empty: 'No members here.',
    row: (r) => [['Member', <strong key="n">{r.name}</strong>], ['Phone', <>{r.phone || 'No number'}{r.phone_verified ? null : <span className="block text-amber-800">Not confirmed</span>}</>], ['To check', r.pending_documents ? `${r.pending_documents} document${r.pending_documents > 1 ? 's' : ''}` : 'Nothing sent'], ['Joined', since(r)], ['Status', <ReviewBadge key="s" status={r.status} />]],
  },
  drivers: {
    search: 'Name or phone', status: said(['pending', 'active', 'rejected', 'suspended', 'deactivated']), empty: 'No drivers here.',
    row: (r) => [['Driver', <strong key="n">{r.name}</strong>], ['Phone', r.phone || 'No number'], ['Vehicles', r.vehicles], ['May drive', r.driver_ready ? <Badge key="d" tone="green">Ready</Badge> : <Badge key="d" tone="amber">Not ready</Badge>], ['Status', <ReviewBadge key="s" status={r.status} />]],
  },
  vehicles: {
    search: 'Owner, plate or model', status: said(['pending', 'approved', 'rejected', 'resubmission_required', 'suspended']), empty: 'No vehicles here.',
    row: (r) => [['Vehicle', <><strong>{r.vehicle}</strong><span className="block text-slate-600">{VEHICLE_LABELS[r.vehicle_type]}, {r.capacity} seats, {r.fuel}</span></>], ['Number plate', formatRegistrationNumber(r.registration)], ['Owner', r.owner], ['Added', since(r)], ['Status', r.is_active ? <ReviewBadge key="s" status={r.status} /> : <Badge key="s">Removed</Badge>]],
  },
  documents: {
    search: 'Owner, document or plate', status: [...said(['pending', 'under_review', 'approved', 'resubmission_required', 'rejected', 'suspended', 'expired']), ['expiring', 'Ends within 30 days']], empty: 'No documents here.',
    row: (r) => [['Document', <strong key="n">{formatDocCategory(r.category)}</strong>], ['Owner', r.owner], ['Vehicle', r.registration ? `${r.vehicle}, ${formatRegistrationNumber(r.registration)}` : 'Not for a vehicle'], ['Sent', since(r)], ['Valid until', r.expires_at ? formatDay(`${r.expires_at}T12:00:00+05:30`) : 'No date'], ['Status', <ReviewBadge key="s" status={r.status} />]],
  },
  rides: {
    search: 'Reference, driver or place', dates: 'Departure', status: Object.entries(RIDE_STATUS).filter(([k]) => k !== 'OPEN').map(([k, v]) => [k, v.label]), empty: 'No rides here.',
    row: (r) => [['Ride', <><strong>{r.reference}</strong><span className="block text-slate-600">{trip(r)}</span></>], ['Departure', formatRideTime(r.departure_at)], ['Driver', r.driver], ['Seats taken', `${r.reserved_seats} of ${r.seats_offered}`], ['Status', <RideStatusBadge key="s" status={r.status} />]],
  },
  requests: {
    search: 'Passenger or place', dates: 'Sent', status: [['OPEN', 'Open'], ['FULFILLED', 'Booked'], ['CANCELLED', 'Cancelled'], ['EXPIRED', 'Ended']], empty: 'No requests here.',
    row: (r) => [['Passenger', <><strong>{r.passenger}</strong><span className="block text-slate-600">{trip(r)}</span></>], ['Wants to leave', formatRideTime(r.departure_at)], ['Seats', r.seats], ['Driver offers', r.invites], ['Status', <RideStatusBadge key="s" status={r.status} />]],
  },
  bookings: {
    search: 'Reference or name', dates: 'Booked', status: Object.entries(BOOKING_STATUS).map(([k, v]) => [k, v.label]), empty: 'No bookings here.',
    row: (r) => [['Booking', <><strong>{r.reference}</strong><span className="block text-slate-600">{trip(r)}</span></>], ['Departure', formatRideTime(r.departure_at)], ['Passenger', r.passenger], ['Driver', r.driver], ['Status', <><RideStatusBadge status={r.status} />{r.reason ? <span className="mt-1 block text-slate-600">{r.reason}</span> : null}</>]],
  },
  // The queues of a reviewer: one document per row, oldest first.
  queue: {
    search: 'Name or number plate', plain: true, empty: 'All done. Nothing is waiting.',
    row: (r) => [['Document', <><strong>{formatDocCategory(r.category, r.side)}</strong>{r.corrected ? <Badge tone="blue" className="ml-2">Corrected</Badge> : null}{r.registration ? <span className="block text-slate-600">{r.vehicle}, {formatRegistrationNumber(r.registration)}</span> : null}</>],
      ['Member', <>{r.owner}<span className="block text-slate-600">{MEMBER_CATEGORY[r.applicant_category] ?? 'Details missing'}</span></>], ['Sent', waited(r.created_at)], ['Still open', r.missing?.length ? r.missing.map((m) => ITEMS[m]?.label ?? m).join(', ') : 'Nothing else'],
      ['Reviewer', r.reviewer || 'Nobody yet'], ['Status', <><ReviewBadge status={r.status} />{r.reason ? <span className="mt-1 block text-slate-600">{r.reason}</span> : null}</>]],
  },
  conflicts: {
    search: 'Number plate', plain: true, noSearch: true, empty: 'No number plate is used twice.',
    row: (r) => [['Number plate', <strong key="n">{formatRegistrationNumber(r.registration)}</strong>], ['Registered by', `${r.owner}, ${r.vehicle}`], ['Also entered by', r.claimant], ['Since', waited(r.created_at)]],
  },
  flagged: {
    search: '', plain: true, noSearch: true, empty: 'Every published ride has valid papers.',
    row: (r) => [['Ride', <><strong>{r.reference}</strong><span className="block text-slate-600">{trip(r)}</span></>], ['Departure', formatRideTime(r.departure_at)], ['Driver', r.driver], ['Seats taken', `${r.reserved_seats} of ${r.seats_offered}`], ['Why', r.note], ['Status', <RideStatusBadge key="s" status={r.status} />]],
  },
  audit: {
    search: 'Action or name', dates: 'Date', status: [], empty: 'Nothing was recorded here.',
    row: (r) => [['Action', <strong key="a">{sayAction(r.action)}</strong>], ['About', r.target || ''], ['Reason', r.reason || ''], ['By', r.actor || 'System'], ['When', formatRideTime(r.created_at)]],
  },
};
function since(r) { return r.status === 'pending' ? waited(r.created_at) : formatDay(r.created_at); }

// One list for members, vehicles, documents, rides, requests, bookings and the audit log: filters, 30 rows a page, a table on
// wide screens and cards on phones. `fixed` locks the status (verification queues, active rides).
export default function RideAdminList({ kind, fixed = '', queue = '', onMember }) {
  const k = KINDS[kind];
  const [form, setForm] = useState({ status: fixed, search: '', from: '', to: '' });
  const [query, setQuery] = useState(form);
  const [state, setState] = useState({ loading: true, rows: [], more: false, error: '' });
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const load = useCallback(async (offset = 0) => {
    const mine = ++turn.current;
    setBusy(true);
    const { data, error } = await (queue ? getRideReviewQueue(queue, { search: query.search, offset }) : getRideAdminList(kind, { ...query, offset }));
    if (mine !== turn.current) return;
    setBusy(false);
    setState((s) => ({ loading: false, rows: error ? s.rows : offset ? [...s.rows, ...data] : data, more: data.length === 30, error: error || '' }));
  }, [kind, query, queue]);
  useEffect(() => { load(); return () => { turn.current += 1; }; }, [load]);

  const pick = (key) => (e) => { const next = { ...form, [key]: e.target.value }; setForm(next); setQuery(next); };
  async function cancel(r) {
    const reason = await ask({ title: `Cancel ride ${r.reference}?`, text: 'The driver and all passengers are told and see your reason.', input: { label: 'Reason', min: 3 }, confirm: 'Cancel ride', cancel: 'Keep it', danger: true });
    if (!reason) return;
    const { error } = await adminCancelRide(r.id, reason);
    if (error) toast.error(error); else { toast.success('Ride cancelled'); load(); }
  }
  async function plate(r, release) {
    const note = await ask(release ? { title: `Release ${formatRegistrationNumber(r.registration)}?`, text: `The vehicle of ${r.owner} is removed, and ${r.claimant} can register it. Check the registration certificate first.`, input: { label: 'What did you check?', min: 10, long: true }, confirm: 'Release plate', danger: true }
      : { title: `Keep the plate with ${r.owner}?`, text: `${r.claimant} is told that the plate stays with its owner.`, input: { label: 'What did you check?', min: 10, long: true }, confirm: 'Keep' });
    if (!note) return;
    const { error } = await resolveRidePlateConflict(r.id, release, note);
    if (error) toast.error(error); else { toast.success('Decided'); load(); }
  }
  const person = (r) => (['members', 'drivers', 'vehicles', 'documents', 'queue'].includes(kind) ? r.user_id : null);
  const actions = (r) => (person(r) && onMember ? <Button small variant={r.status === 'pending' ? 'primary' : 'secondary'} onClick={() => onMember(r.user_id, ['documents', 'queue'].includes(kind) ? r.id : null)}>{r.status === 'pending' ? 'Check' : 'Open'}</Button>
    : kind === 'conflicts' ? <span className="flex flex-wrap justify-end gap-2 max-md:justify-start"><Button small variant="secondary" onClick={() => onMember(r.user_id)}>Open owner</Button><Button small variant="dark" onClick={() => plate(r, false)}>Keep</Button><Button small variant="quiet" className="!text-rose-700" onClick={() => plate(r, true)}>Release</Button></span>
    : ['rides', 'flagged'].includes(kind) && ['PUBLISHED', 'FULL'].includes(r.status) ? <Button small variant="quiet" className="!text-rose-700" onClick={() => cancel(r)}>Cancel ride</Button> : null);
  const id = (r, i) => r.id ?? r.user_id ?? i;
  const filtered = query.search || query.from || query.to || (query.status && !fixed);
  return (
    <div className="space-y-4">
      {k.noSearch ? null : <form role="search" onSubmit={(e) => { e.preventDefault(); setQuery({ ...form }); }} className="a-filter is-dates rm-card flex flex-wrap items-end gap-3 p-4">
        <Field label={k.search} className="min-w-[14rem] flex-1 sm:max-w-sm"><span className="flex gap-2"><input type="search" value={form.search} maxLength={60} onChange={(e) => setForm({ ...form, search: e.target.value })} className="rm-input min-w-0" /><Button type="submit" variant="secondary" aria-label="Search" className="!px-3.5"><Search className="h-5 w-5" aria-hidden="true" /></Button></span></Field>
        {!fixed && k.status?.length ? <Field label="Status" className="min-w-[9rem]"><select value={form.status} onChange={pick('status')} className="rm-input"><option value="">All</option>{k.status.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field> : null}
        {k.plain ? null : <><Field label={`${k.dates ?? 'Added'} from`}><input type="date" value={form.from} max={form.to || undefined} onChange={pick('from')} className="rm-input" /></Field>
        <Field label="to"><input type="date" value={form.to} min={form.from || undefined} onChange={pick('to')} className="rm-input" /></Field></>}
      </form>}
      {state.loading ? <Skeleton n={4} className="h-16" /> : state.error && !state.rows.length ? <Failed message={state.error} onRetry={() => load()} /> : !state.rows.length ? <Empty title={filtered ? 'Nothing matches these filters.' : fixed === 'pending' ? 'All done. Nothing is waiting.' : k.empty} /> : (
        <>
          {state.error ? <Failed message={state.error} onRetry={() => load()} /> : null}
          <div role="region" aria-label="Results" tabIndex={0} className="rm-card hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-600">{k.row(state.rows[0]).map(([h]) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}<th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody className="divide-y divide-slate-100">{state.rows.map((r, i) => <tr key={id(r, i)} className="align-top hover:bg-slate-50">{k.row(r).map(([h, v]) => <td key={h} className="max-w-[20rem] break-words px-4 py-3 text-ink">{v}</td>)}<td className="px-4 py-2 text-right">{actions(r)}</td></tr>)}</tbody>
            </table>
          </div>
          <ul className="space-y-3 md:hidden">
            {state.rows.map((r, i) => {
              const cells = k.row(r);
              const act = actions(r);
              return (
                <li key={id(r, i)} className="rm-card p-4 text-sm">
                  <div className="flex items-start justify-between gap-3 text-ink"><div className="min-w-0 break-words">{cells[0][1]}</div>{cells.at(-1)[0] === 'Status' ? <div className="shrink-0">{cells.at(-1)[1]}</div> : null}</div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">{cells.slice(1, cells.at(-1)[0] === 'Status' ? -1 : undefined).map(([h, v]) => <div key={h}><dt className="text-slate-600">{h}</dt><dd className="break-words text-ink">{v || 'None'}</dd></div>)}</dl>
                  {act ? <div className="mt-3 border-t border-slate-100 pt-3">{act}</div> : null}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><p role="status">{state.rows.length}{state.more ? ' shown, there are more' : ` row${state.rows.length === 1 ? '' : 's'}`}</p>{state.more ? <Button small variant="secondary" busy={busy} onClick={() => load(state.rows.length)}>Show 30 more</Button> : null}</div>
        </>
      )}
    </div>
  );
}
