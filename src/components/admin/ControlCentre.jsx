import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, FileClock, FileSpreadsheet, HandCoins, Inbox, PauseCircle, RotateCcw, ShieldAlert, Ticket, Undo2 } from 'lucide-react';
import ErrorState from '../common/ErrorState';
import DayChart from './DayChart';
import Photo from '../look/Photo';
import { Text } from './fields';
import { getControlNumbers } from '../../services/controlService';
import { isRideMateEnabled } from '../../services/rideFeatureFlag';
import { downloadCsv } from '../../utils/csv';
import { BRAND } from '../../config/brand';

const DAY = 86400000;
const ist = (t) => new Date(t + 5.5 * 3600000).toISOString().slice(0, 10);
const before = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);
const money = (paise) => `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: paise % 100 ? 2 : 0, minimumFractionDigits: paise % 100 ? 2 : 0 })}`;
const PRESETS = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']];
const ART = { Train: 'train', Flight: 'flight', Bus: 'bus', RideMate: 'car' };
const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
const COLUMNS = [['requests', 'Requests'], ['confirmed', 'Confirmed'], ['cancelled', 'Cancelled'], ['payments', 'Payments'], ['gross', 'Customers paid', 1], ['refunded', 'Refunded', 1], ['supplier', 'Tickets, fuel shares', 1], ['tax', 'Tax', 1], ['gateway', 'Razorpay charge', 1], ['coupon', 'Coupons', 1], ['net', 'Left, estimate', 1]];

function Waiting({ now }) {
  const rides = isRideMateEnabled();
  const items = [
    ['New requests', now.new_requests, 0, '/admin/requests', Inbox, 'sun'], ['Waiting for a price', now.to_quote, 0, '/admin/bookings?status=under_review', FileSpreadsheet, 'sun'], ['Customer has to accept', now.quotes_open, 0, '/admin/bookings?status=quotation_sent', FileClock, 'sky'],
    ['Paid, ticket not booked', now.to_book, now.to_book_paise, '/admin/tickets?filter=needs_ticket', Ticket, 'sun'], ['Refunds to handle', now.refund_cases, now.refund_cases_paise, '/admin/refunds', RotateCcw, 'dusk'],
    ...(rides ? [['Fuel shares to send', now.settlements, now.settlements_paise, '/admin/ridemate?section=payments&show=payout_due', HandCoins, 'leaf'], ['Ride refunds to send', now.ride_refunds, now.ride_refunds_paise, '/admin/ridemate?section=payments&show=refund_due', Undo2, 'dusk'], ['Ride payments on hold', now.on_hold, 0, '/admin/ridemate?section=payments&show=on_hold', PauseCircle, 'sky'], ['Safety reports', now.reports, 0, '/admin/ridemate?section=reports', ShieldAlert, 'red']] : []),
  ];
  const open = items.filter(([, n]) => n), done = items.filter(([, n]) => !n).map(([l]) => l.toLowerCase());
  return (
    <section aria-labelledby="needs-action" className="space-y-3">
      <h2 id="needs-action" className="text-xl font-semibold text-ink">Needs action now</h2>
      {open.length ? <ul className="a-dos">{open.map(([label, n, paise, to, Icon, tone]) => (
        <li key={label}><Link to={to} className={`a-do is-${tone}`}>
          <span className="a-do-top"><span className="a-do-icon"><Icon className="h-5 w-5" aria-hidden="true" /></span><ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
          <span className="a-do-n">{n}</span>
          <span className="a-do-what">{label}</span>{paise ? <span className="a-do-money">{money(paise)}</span> : null}</Link></li>
      ))}</ul> : <p className="card-surface p-4 text-sm text-slate-700">Nothing is waiting for you.</p>}
      {open.length && done.length ? <p className="text-sm text-slate-600">Nothing open: {done.join(', ')}.</p> : null}
    </section>
  );
}

// The overview of the whole business: what is open, what came in, and what is left after everybody else got their part.
export default function ControlCentre() {
  const [today] = useState(() => ist(Date.now()));
  const [range, setRange] = useState(() => ({ from: before(today, 29), to: today }));
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    const { data, error } = await getControlNumbers(range.from, range.to);
    setState((s) => ({ loading: false, data: data ?? s.data, error: error || '' }));
  }, [range]);
  useEffect(() => { load(); }, [load]);
  const { data, error, loading } = state;
  if (!data) return loading ? <div className="space-y-4" role="status"><span className="sr-only">Loading the numbers</span>{[1, 2, 3].map((n) => <div key={n} className="skeleton h-28 rounded-2xl" />)}</div> : <ErrorState message={error} onRetry={load} />;

  const rows = data.services.filter((s) => s.service !== 'RideMate' || isRideMateEnabled());
  const total = Object.fromEntries(['requests', 'confirmed', 'payments', 'gross', 'refunded', 'supplier', 'guessed', 'tax', 'gateway', 'gateway_unknown', 'coupon', 'net'].map((k) => [k, sum(rows, k)]));
  const travel = rows.filter((s) => s.service !== 'RideMate'), rides = rows.filter((s) => s.service === 'RideMate');
  const columns = COLUMNS.filter(([k]) => !['tax', 'coupon', 'refunded', 'cancelled'].includes(k) || sum(rows, k)); // nothing to say, no column
  const cell = (s, k, m) => (k === 'gateway' && s.gateway_unknown && !s.gateway ? 'not known' : m ? money(s[k]) : s[k]);
  const save = () => downloadCsv(`overview-${range.from}-to-${range.to}.csv`, [['Service', ...COLUMNS.map(([, l, m]) => (m ? `${l} (INR)` : l))], ...rows.map((s) => [s.service, ...COLUMNS.map(([k, , m]) => (m ? (s[k] / 100).toFixed(2) : s[k]))])]);
  const steps = [
    ['Customers paid', total.gross], ['Refunded to customers', -total.refunded], ['Tickets, paid to railways and airlines', -sum(travel, 'supplier')], ...(rides.length ? [['Fuel shares, paid to drivers', -sum(rides, 'supplier')]] : []),
    ['Tax on the fees, to pay on', -total.tax], ['Razorpay charges known so far', -total.gateway],
  ];
  const notes = [
    total.gateway_unknown ? `The Razorpay charge is not known for ${total.gateway_unknown} of ${total.payments} payments, so the real amount is lower.` : '',
    total.guessed ? `For ${total.guessed} booking${total.guessed === 1 ? '' : 's'} the real ticket cost was not entered; the quoted fare is used.` : '',
    total.coupon ? `Coupons worth ${money(total.coupon)} already lowered what customers paid.` : '',
  ].filter(Boolean);
  return (
    <div className="space-y-8">
      <Waiting now={data.now} />
      <section aria-labelledby="period" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="period" className="text-xl font-semibold text-ink">In this period</h2>
          <div className="flex flex-wrap items-end gap-2">
            {PRESETS.map(([n, label]) => { const from = before(today, n - 1); return <button key={n} type="button" aria-pressed={range.from === from && range.to === today} onClick={() => setRange({ from, to: today })} className="chip">{label}</button>; })}
            <Text label="From" type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
            <Text label="To" type="date" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
            <button type="button" className="btn-secondary min-h-[44px]" onClick={save}><Download className="h-4 w-4" aria-hidden="true" />Export CSV</button>
          </div>
        </div>
        {error ? <ErrorState message={error} onRetry={load} /> : null}
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <dl className="a-sum on-dark">
            {[['Customers paid', money(total.gross), 'Not your revenue: most of it goes on'], ['Requests', total.requests], ['Confirmed', total.confirmed], ['Payments', total.payments]].map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd className="a-sum-n">{value}</dd>{note ? <dd className="a-sum-note">{note}</dd> : null}</div>)}
          </dl>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="card-surface min-w-0 p-5"><DayChart days={data.days} from={range.from} to={range.to} money={money} /></div>
            <div className="card-surface min-w-0 p-5">
              <h3 className="font-semibold text-ink">Where the money goes</h3>
              <dl className="a-ways">
                {steps.filter(([, n], i) => i === 0 || n).map(([label, n], i) => <div key={label} style={{ '--w': total.gross ? Math.min(1, Math.abs(n) / total.gross) : 0 }} className={i ? '' : 'is-in'}><dt>{label}</dt><dd>{money(n)}</dd></div>)}
                <div className="is-left" style={{ '--w': total.gross ? Math.max(0, Math.min(1, total.net / total.gross)) : 0 }}><dt>Left for {BRAND}, estimate</dt><dd>{money(total.net)}</dd></div>
              </dl>
              {notes.length ? <ul className="mt-3 space-y-1 text-sm text-slate-600">{notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
            </div>
          </div>
          <div className="card-surface p-5">
            <h3 className="font-semibold text-ink">By service</h3>
            <div role="region" aria-label="Numbers by service" tabIndex={0} className="mt-2 overflow-x-auto"><table className="w-full min-w-[46rem] text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="py-2 pr-3 text-left font-semibold">Service</th>{columns.map(([k, l]) => <th key={k} scope="col" className="py-2 pl-3 text-right align-bottom font-semibold">{l}</th>)}</tr></thead>
              <tbody>{rows.map((s) => <tr key={s.service} className="border-b border-slate-100 tabular-nums"><th scope="row" className="whitespace-nowrap py-2.5 pr-3 text-left font-semibold text-ink"><Photo type={ART[s.service] ?? 'train'} className="a-mini" />{s.service}</th>{columns.map(([k, , m]) => <td key={k} className={`py-2.5 pl-3 text-right ${k === 'net' ? 'font-semibold text-ink' : ''}`}>{cell(s, k, m)}</td>)}</tr>)}</tbody>
            </table></div>
            <p className="mt-3 text-sm text-slate-600">Requests count by the day they came in, money by the day it was paid. For the exact earning of each booking open <Link to="/admin/reports" className="font-semibold text-brand-800 underline">Reports</Link>.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
