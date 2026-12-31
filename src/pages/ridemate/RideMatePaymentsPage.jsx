import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Printer, ReceiptIndianRupee, Wallet } from 'lucide-react';
import { Lines, TOLL } from '../../components/ridemate/RideFare';
import { Badge, Button, Card, Empty, Failed, Notice, PageTitle, Sheet, Skeleton, Tabs, useLoad } from '../../components/ridemate/ui';
import { getMyRidePayments, rupees } from '../../services/ridePaymentService';
import { formatDate } from '../../utils/rideFormat';

const OPEN = ['unpaid', 'creating', 'ready'];
const PAID = ['paid', 'payout_due', 'payout_done', 'on_hold'];
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const passengerState = (r) => (r.disputed && OPEN.includes(r.state) ? ['Being checked', 'amber'] : OPEN.includes(r.state) ? (r.state === 'unpaid' ? ['To pay', 'amber'] : ['Not completed', 'amber'])
  : { refund_due: ['Refund on its way', 'blue'], refunded: ['Refunded', 'grey'] }[r.state] ?? ['Paid', 'green']);
const driverState = (r) => (r.disputed && r.state !== 'payout_done' ? ['Being checked', 'amber'] : OPEN.includes(r.state) ? ['Passenger has not paid yet', 'grey']
  : { payout_due: ['YatraSetu sends it to you', 'blue'], payout_done: ['Sent to you', 'green'], on_hold: ['Being checked', 'amber'], refund_due: ['Goes back to the passenger', 'grey'], refunded: ['Went back to the passenger', 'grey'] }[r.state] ?? ['Paid by the passenger', 'blue']);

function Receipt({ r, onClose }) {
  return (
    <Sheet open title="Payment receipt" onClose={onClose} footer={<Button className="flex-1" icon={Printer} onClick={() => window.print()}>Print or save as PDF</Button>}>
      <div className="rm-receipt space-y-4 text-sm">
        <div><p className="font-display text-lg font-bold text-ink">YatraSetu RideMate</p><p className="text-slate-600">Receipt for a shared ride. This is not a tax invoice.</p></div>
        {r.test ? <Notice title="Sandbox: this was a test">No real money moved.</Notice> : null}
        <Lines rows={[['Booking', r.booking_reference], ['Ride', r.ride_reference], ['Date of the ride', formatDate(r.departure_at)], ['Route', `${r.from} to ${r.to}`], ['Seats', r.seats], ['Driver', r.driver], ['Paid on', r.paid_at ? formatDate(r.paid_at) : ''], ['Paid with', r.method ? `Razorpay, ${r.method}` : 'Razorpay'], ['Payment ID', <span key="id" className="break-all">{r.payment_id}</span>]]} />
        <Lines rows={[['Fuel share, passed on to the driver', rupees(r.share_paise)], ['Platform fee', rupees(r.platform_fee_paise)], ['Fixed fee', rupees(r.transaction_fee_paise)], r.tax_paise ? ['Tax on the fees', rupees(r.tax_paise)] : null]} total={['Total paid', rupees(r.amount_paise)]} />
        {r.refunded_paise ? <Lines rows={[['Refunded', rupees(r.refunded_paise)]]} /> : null}
        <p className="text-slate-600">{TOLL}</p>
      </div>
    </Sheet>
  );
}

function Totals({ rows }) {
  return <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{rows.map(([k, v]) => <div key={k} className="rm-card p-4"><dt className="text-sm text-slate-600">{k}</dt><dd className="font-display text-xl font-bold tabular-nums text-ink">{rupees(v)}</dd></div>)}</dl>;
}

export default function RideMatePaymentsPage() {
  const [params, setParams] = useSearchParams();
  const role = params.get('as') === 'driver' ? 'driver' : 'passenger';
  const { loading, data, error, reload } = useLoad(useCallback(() => getMyRidePayments(role), [role]));
  const [receipt, setReceipt] = useState(null);
  const driver = role === 'driver';
  const real = (data ?? []).filter((r) => !r.test); // a test moves no money, so it is in no total
  const list = data ?? [];
  const totals = driver
    ? [['Waiting for the passenger', sum(real.filter((r) => OPEN.includes(r.state)), 'share_paise')], ['On its way to you', sum(real.filter((r) => ['payout_due', 'paid'].includes(r.state)), 'share_paise')], ['Sent to you', sum(real, 'payout_paise')]]
    : [['To pay', sum(real.filter((r) => OPEN.includes(r.state) && !r.disputed), 'amount_paise')], ['Paid', sum(real.filter((r) => PAID.includes(r.state)), 'amount_paise')], ['Refunded', sum(real, 'refunded_paise')]];
  return (
    <>
      <PageTitle title="Payments" text={driver ? 'What your passengers paid towards the fuel, and when YatraSetu sent it to you.' : 'What you owe and paid for your shared rides.'} />
      <Tabs label="Show payments as" value={role} onChange={(id) => setParams(id === 'driver' ? { as: 'driver' } : {}, { replace: true })} items={[{ id: 'passenger', label: 'As a passenger' }, { id: 'driver', label: 'As a driver' }]} />
      {loading ? <Skeleton n={3} /> : error ? <Failed message={error} onRetry={reload} /> : !list.length ? (
        <Empty icon={Wallet} title={driver ? 'No shares yet' : 'Nothing to pay'} text={driver ? 'When a ride with a fuel share is completed, you see here what comes back to you.' : 'You pay for a ride only after it is completed. It then appears here.'} />
      ) : (
        <>
          <Totals rows={totals} />
          {driver ? <Notice className="mb-5" title="This is your fuel cost coming back, not income">Passengers share the running cost of a journey you make anyway. You always bear your own part.</Notice> : null}
          <ul className="space-y-3">
            {list.map((r) => {
              const [label, tone] = (driver ? driverState : passengerState)(r);
              const due = !driver && OPEN.includes(r.state) && r.enabled && !r.disputed;
              const link = `/customer/ridemate/bookings/${r.booking_id}`;
              return (
                <Card as="li" key={r.booking_id}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <div className="min-w-0"><p className="break-words font-semibold text-ink">{r.from} to {r.to}</p><p className="text-sm text-slate-600">{formatDate(r.departure_at)} &middot; {driver ? r.passenger : r.driver} &middot; {r.booking_reference}</p></div>
                    <p className="font-display text-xl font-bold tabular-nums text-ink">{rupees(driver ? r.share_paise : r.amount_paise)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700"><Badge tone={tone}>{label}</Badge>{r.test ? <Badge tone="blue">Sandbox, no real money</Badge> : null}
                    {driver && r.payout_utr ? <span className="break-all">{formatDate(r.payout_at)}, UTR <strong className="text-ink">{r.payout_utr}</strong></span> : null}
                    {!driver && r.refunded_paise ? <span>{rupees(r.refunded_paise)} refunded</span> : null}
                    {!driver && r.state === 'unpaid' && !r.enabled && !r.disputed ? <span>Payments are paused at the moment. You can pay when they are open again.</span> : null}
                  </div>
                  {driver ? null : <p className="mt-2 text-sm text-slate-600">{rupees(r.share_paise)} fuel share, {rupees(r.platform_fee_paise)} platform fee, {rupees(r.transaction_fee_paise)} fixed fee{r.tax_paise ? `, ${rupees(r.tax_paise)} tax` : ''}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {due ? <Button small to={link}>Pay now</Button> : null}
                    {!driver && r.payment_id ? <Button small variant="secondary" icon={ReceiptIndianRupee} onClick={() => setReceipt(r)}>Receipt</Button> : null}
                    <Button small variant="quiet" to={link}>Open booking</Button>
                  </div>
                </Card>
              );
            })}
          </ul>
        </>
      )}
      {receipt ? <Receipt r={receipt} onClose={() => setReceipt(null)} /> : null}
    </>
  );
}
