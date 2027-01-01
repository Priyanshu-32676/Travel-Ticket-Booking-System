import { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import RideAccounts from './RideAccounts';
import { Lines } from './RideFare';
import { Badge, Button, Card, Empty, Failed, Field, Notice, Skeleton, ask } from './ui';
import { exportRideSettlements, getRideSettlements, markRidePayoutDone, resolveRidePayment, returnRidePayout, rupees, showPayoutUpi, syncRideRefund, upiPayLink } from '../../services/ridePaymentService';
import { downloadCsv } from '../../utils/csv';
import { formatRideTime, istDate } from '../../utils/rideFormat';
import { BRAND } from '../../config/brand';

const FILTERS = [
  ['', 'Needs action'], ['all', 'All payments'], ['payout_due', 'Send to driver'], ['payout_done', 'Sent to driver'], ['fee_kept', 'Fee only, driver paid directly'], ['returned', 'Transfer came back'], ['disputed', 'On hold or questioned'],
  ['checking', 'Payment not confirmed yet'], ['refund_due', 'Refund to passenger'], ['refunded', 'Refunded'], ['on_hold', 'On hold, to decide'],
];
const STATES = {
  creating: ['Payment not confirmed yet', 'grey'], ready: ['Payment not confirmed yet', 'grey'], paid: ['Paid, ride not finished', 'blue'], payout_due: ['Send to driver', 'amber'], payout_done: ['Sent to driver', 'green'],
  fee_kept: ['Fee received', 'green'], on_hold: ['On hold, to decide', 'red'], refund_due: ['Refund to passenger', 'amber'], refunded: ['Refunded', 'grey'],
};
const confirmed = (p) => !['creating', 'ready'].includes(p.state);
const stateName = (p) => STATES[p.state]?.[0] ?? p.state;
const paise = (n) => (n == null ? '' : (n / 100).toFixed(2));
const COLUMNS = [
  ['Booking ID', (p) => p.booking_reference], ['Ride', (p) => p.ride_reference], ['Ride date', (p) => formatRideTime(p.departure_at)], ['Driver', (p) => p.driver], ['Passenger', (p) => p.passenger],
  ['Passenger paid (INR)', (p) => (confirmed(p) ? paise(p.amount_paise) : '0.00')], ['Fuel share of the driver (INR)', (p) => paise(p.direct_paise ?? p.share_paise)], ['Share paid directly to the driver', (p) => (p.direct_paise == null ? 'no' : DIRECT[p.share_state] ?? 'after the ride')], ['Platform fee after discount (INR)', (p) => paise(p.platform_fee_paise)], ['Coupon discount (INR)', (p) => paise(p.discount_paise)],
  ['Fixed fee (INR)', (p) => paise(p.transaction_fee_paise)], ['Tax (INR)', (p) => paise(p.tax_paise)], ['Razorpay charge (INR)', (p) => (p.gateway_fee_paise == null ? 'not reported' : paise(p.gateway_fee_paise))], ['Refunded (INR)', (p) => paise(p.refunded_paise)],
  ['Payment confirmed by Razorpay', (p) => (confirmed(p) ? 'yes' : 'no')], ['Razorpay payment', (p) => p.gateway_payment_id], ['Paid on', (p) => (p.paid_at ? formatRideTime(p.paid_at) : '')], ['Settlement', stateName],
  ['Sent to driver (INR)', (p) => paise(p.payout_paise)], ['Driver UPI (hidden)', (p) => p.payout_upi], ['UTR (typed by hand)', (p) => p.payout_utr], ['Recorded on', (p) => (p.payout_at ? formatRideTime(p.payout_at) : '')], ['Recorded by', (p) => p.payout_admin],
  ['Transfers that came back', (p) => p.returns.map((r) => r.utr).join(' ')], ['Test', (p) => (p.test ? 'yes, no real money' : 'no')],
];
const DIRECT = { due: 'the passenger has not paid the driver yet', sent: 'the passenger says it was sent', received: 'the driver says it arrived' };
const copyText = (text, done) => navigator.clipboard.writeText(text).then(() => toast.success(done), () => toast.error('Could not copy'));
const NONE = { from: '', to: '', search: '' };

// Every payment of a shared ride and what happened to it. The money itself is sent by hand from the bank or UPI app of the business.
export default function RideSettlements({ show = '' }) {
  const [filter, setFilter] = useState(() => ({ ...NONE, state: FILTERS.some(([k]) => k === show) ? show : '' }));
  const [typed, setTyped] = useState('');
  const [list, setList] = useState({ loading: true, rows: [], count: 0, totals: null, error: '' });
  const [version, setVersion] = useState(0);
  const [opened, setOpened] = useState({}); // UPI IDs that were opened on this screen, and only until the list is loaded again
  const [exporting, setExporting] = useState(false);
  const load = useCallback(async (offset = 0) => {
    const { data, error } = await getRideSettlements(filter, offset);
    setList((l) => (error ? { ...l, loading: false, error } : { ...data, loading: false, error: '', rows: offset ? [...l.rows, ...data.rows] : data.rows }));
  }, [filter]);
  useEffect(() => { setList((l) => ({ ...l, loading: true, rows: [] })); setOpened({}); load(); }, [load]);
  const reload = () => { setOpened({}); load(); setVersion((n) => n + 1); }; // the accounts follow every change
  const set = (patch) => setFilter((f) => ({ ...f, ...patch }));

  async function act(promise, message) {
    const { error } = await promise;
    if (error) toast.error(error); else { toast.success(message); reload(); }
  }
  async function open(p) {
    const { data: d, error } = await showPayoutUpi(p.id);
    if (error) toast.error(error); else setOpened((o) => ({ ...o, [p.id]: d }));
  }
  async function paidOut(p) {
    const utr = await ask({ title: `Record the payout of ${rupees(p.payable_paise)}`, text: p.test ? 'This is a sandbox payment. Do not send real money. Write any reference, for example SANDBOX0001.' : `Only after you have sent ${rupees(p.payable_paise)} to ${opened[p.id].upi} (${p.payout_name}).`, input: { label: 'UTR of the UPI payment', min: 6, max: 40 }, confirm: 'Record payout' });
    if (utr) act(markRidePayoutDone(p, utr, opened[p.id].ref), 'Payout recorded');
  }
  async function cameBack(p) {
    const why = await ask({ title: `Did the bank return ${rupees(p.payout_paise)}?`, text: `Only when the money of UTR ${p.payout_utr} is back in your account. The payment is then due again, and this UTR stays on record.`, input: { label: 'What did the bank say?', min: 5 }, confirm: 'The money came back', danger: true });
    if (why) act(returnRidePayout(p.id, why), 'The payment is due again');
  }
  async function resolve(p, to) {
    const refund = to === 'refund_due', keep = to === 'fee_kept';
    const note = await ask({ title: refund ? 'Refund the passenger?' : keep ? 'Keep the fee?' : 'Pay the driver?', input: { label: refund ? 'Why should the passenger be refunded?' : keep ? 'Why does the fee stay with you?' : 'Why should the driver be paid?', min: 5 }, confirm: refund ? 'Refund passenger' : keep ? 'Keep the fee' : 'Pay driver', danger: refund });
    if (note) act(resolveRidePayment(p.id, to, note), 'Payment updated');
  }
  async function checkRefund(p) {
    const { data: r, error } = await syncRideRefund(p.id);
    if (error) { toast.error(error); return; }
    if (r.refunded_paise >= p.amount_paise) toast.success('Refund confirmed by Razorpay');
    else toast(`Razorpay shows ${rupees(r.refunded_paise)} refunded so far.`);
    reload();
  }
  async function saveFile() {
    setExporting(true);
    const { data, error } = await exportRideSettlements(filter);
    setExporting(false);
    if (error) { toast.error(error); return; }
    downloadCsv(`ridemate-settlements-${istDate()}.csv`, [COLUMNS.map(([name]) => name), ...data.map((p) => COLUMNS.map(([, value]) => value(p)))]);
    toast.success(`${data.length} payment${data.length === 1 ? '' : 's'} saved`);
  }

  const { loading, rows, count, totals, error } = list;
  const filtered = filter.state || filter.from || filter.to || filter.search;
  return (
    <div className="space-y-5">
      <Card title="Settlements" text="What each passenger paid, and what was sent to the driver." action={<Button small variant="secondary" icon={Download} busy={exporting} disabled={!count} onClick={saveFile}>Export CSV</Button>}>
        <form role="search" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_2fr]" onSubmit={(e) => { e.preventDefault(); set({ search: typed.trim() }); }}>
          <Field label="Show"><select value={filter.state} onChange={(e) => set({ state: e.target.value })} className="rm-input">{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="From day"><input type="date" value={filter.from} max={filter.to || istDate()} onChange={(e) => set({ from: e.target.value })} className="rm-input" /></Field>
          <Field label="To day"><input type="date" value={filter.to} min={filter.from} max={istDate()} onChange={(e) => set({ to: e.target.value })} className="rm-input" /></Field>
          <div className="flex items-end gap-2">
            <Field label="Search" className="min-w-0 flex-1"><input type="search" value={typed} maxLength={80} placeholder="Booking, driver, UTR or payment" onChange={(e) => { setTyped(e.target.value); if (!e.target.value) set({ search: '' }); }} className="rm-input" /></Field>
            <Button type="submit" variant="dark" icon={Search} aria-label="Search settlements" />
          </div>
        </form>
        {totals ? <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-5">{[['Passengers paid', 'paid'], [`Fees of ${BRAND}`, 'fees'], ['Refunded', 'refunded'], ['Still to send', 'to_send'], ['Sent to drivers', 'sent']].map(([label, k]) => <div key={k}><dt className="text-slate-600">{label}</dt><dd className="font-display text-xl font-bold tabular-nums text-ink">{rupees(totals[k])}</dd></div>)}</dl> : null}
        {totals ? <p className="mt-3 text-sm text-slate-600">{count} payment{count === 1 ? '' : 's'} in this list. Sandbox tests are not in the totals. What drivers get is their fuel cost, not your revenue.</p> : null}
      </Card>
      <details className="rm-card p-4 text-sm"><summary className="cursor-pointer font-semibold text-ink">How to pay a driver</summary><ol className="mt-3 list-decimal space-y-1 pl-5 text-slate-700"><li>Open the UPI ID of the driver. The audit log notes who opened it.</li><li>Pay with the UPI button. On a phone it opens your UPI app with the amount filled in. Pay when the money has reached your bank account.</li><li>Record the UTR here. Make refunds in the Razorpay Dashboard; they appear here within 5 minutes.</li></ol></details>
      {loading ? <Skeleton n={2} /> : error && !rows.length ? <Failed message={error} onRetry={() => load()} /> : !rows.length ? <Empty title={filtered ? 'No payment fits these filters.' : 'Nothing waits for you.'} text={filtered ? '' : 'Paid rides that need a transfer or a decision appear here.'} /> : rows.map((p) => (
        <article key={p.id} className="rm-card p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2"><strong className="text-base text-ink">{p.booking_reference}</strong><Badge tone={STATES[p.state]?.[1]}>{stateName(p)}</Badge>{p.test ? <Badge tone="blue">Sandbox, no real money</Badge> : null}</p>
              <p className="mt-1 text-slate-700">Driver {p.driver}{p.driver_phone ? ` (${p.driver_phone})` : ''} &middot; Passenger {p.passenger}</p>
              <p className="text-slate-600">Ride {p.ride_reference} &middot; {formatRideTime(p.departure_at)}</p></div>
            <p className="text-right"><span className="block text-slate-600">{p.state === 'payout_done' ? 'Sent' : p.state === 'refund_due' ? 'To refund' : p.state === 'refunded' ? 'Refunded' : p.direct_paise != null ? 'Your fee' : 'For the driver'}</span><span className="font-display text-xl font-bold tabular-nums text-ink">{rupees(p.state === 'payout_done' ? p.payout_paise : p.state === 'refunded' ? p.refunded_paise : p.direct_paise != null ? p.amount_paise : p.payable_paise)}</span></p>
          </div>
          <div className="my-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-3"><Lines rows={[p.direct_paise == null ? ['Fuel share for the driver', rupees(p.share_paise)] : null, ['Platform fee', rupees(p.platform_fee_paise + (p.discount_paise ?? 0))], p.discount_paise ? [`Coupon, paid by ${BRAND}`, `− ${rupees(p.discount_paise)}`] : null, ['Fixed fee', rupees(p.transaction_fee_paise)], p.tax_paise ? ['Tax on the fees', rupees(p.tax_paise)] : null]} total={[confirmed(p) ? 'Passenger paid' : 'Passenger has to pay', rupees(p.amount_paise)]} /></div>
            <div className="space-y-1 text-slate-700">
              <p>{confirmed(p) ? <>Payment confirmed by Razorpay{p.paid_at ? `, ${formatRideTime(p.paid_at)}` : ''}</> : 'Razorpay has not confirmed a payment yet'}</p>
              {p.gateway_payment_id ? <p className="break-words text-slate-600">{p.gateway_payment_id}</p> : null}
              {confirmed(p) ? <Lines rows={[['Razorpay charge', p.gateway_fee_paise == null ? 'Not reported yet' : rupees(p.gateway_fee_paise)]]} /> : null}
              {p.refunded_paise ? <p>Refunded {rupees(p.refunded_paise)}</p> : null}
              {p.direct_paise != null ? <p>{rupees(p.direct_paise)} goes straight to the driver after the ride{DIRECT[p.share_state] ? <>: <strong className="text-ink">{DIRECT[p.share_state]}</strong></> : ''}. No bank has confirmed it to the website.</p> : null}
              <p>Driver UPI <strong>{opened[p.id]?.upi ?? (p.payout_upi || 'not added')}</strong>{p.payout_name ? `, ${p.payout_name}` : ''}</p>
              {p.payout_utr ? <p className="break-words">UTR <strong className="text-ink">{p.payout_utr}</strong>, recorded {formatRideTime(p.payout_at)}{p.payout_admin ? ` by ${p.payout_admin}` : ''}. Typed by hand; no bank has confirmed it to the website.</p> : null}
              {(p.returns ?? []).map((r) => <p key={r.utr} className="break-words text-rose-700">Came back: {rupees(r.paise)}, UTR {r.utr}. {r.reason}</p>)}
              {p.status_reason ? <p className="text-slate-600">Reason: {p.status_reason}</p> : null}
            </div>
          </div>
          {p.disputed ? <Notice tone="amber" className="mb-3" title="This booking is being questioned">Decide the report first. Until then nothing can be sent to the driver.</Notice> : null}
          <div className="flex flex-wrap gap-2">
            {p.state === 'payout_due' && p.payout_upi && !p.disputed && !opened[p.id] ? <Button small variant="dark" onClick={() => open(p)}>Show UPI ID</Button> : null}
            {p.state === 'payout_due' && opened[p.id] && !p.disputed ? (
              <>
                {p.test ? null : <><Button small variant="dark" href={upiPayLink(p, opened[p.id].upi)}>Pay {rupees(p.payable_paise)} by UPI</Button><Button small variant="secondary" onClick={() => copyText(opened[p.id].upi, 'UPI ID copied')}>Copy UPI ID</Button><Button small variant="secondary" onClick={() => copyText(paise(p.payable_paise), 'Amount copied')}>Copy amount</Button></>}
                <Button small variant="secondary" onClick={() => paidOut(p)}>Record payout</Button>
              </>
            ) : null}
            {p.state === 'on_hold' ? <Button small variant="dark" onClick={() => resolve(p, p.direct_paise != null ? 'fee_kept' : 'payout_due')}>{p.direct_paise != null ? 'Keep the fee' : 'Pay driver'}</Button> : null}
            {['on_hold', 'payout_due', 'fee_kept'].includes(p.state) ? <Button small variant="secondary" className="!text-rose-700" onClick={() => resolve(p, 'refund_due')}>Refund passenger</Button> : null}
            {p.state === 'refund_due' ? <Button small variant="secondary" onClick={() => checkRefund(p)}>Check refund in Razorpay</Button> : null}
            {p.state === 'payout_done' && list.super ? <Button small variant="quiet" onClick={() => cameBack(p)}>The transfer came back</Button> : null}
            {p.driver ? <Button small variant="quiet" onClick={() => { setTyped(p.driver); set({ state: 'all', search: p.driver }); }}>All of this driver</Button> : null}
          </div>
        </article>
      ))}
      {rows.length && rows.length < count ? <Button variant="secondary" onClick={() => load(rows.length)}>Show 30 more</Button> : null}
      <RideAccounts version={version} />
    </div>
  );
}
