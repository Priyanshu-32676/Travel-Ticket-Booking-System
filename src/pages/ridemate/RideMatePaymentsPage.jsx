import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { Printer, ReceiptIndianRupee, Wallet } from 'lucide-react';
import { Lines, TOLL } from '../../components/ridemate/RideFare';
import { Badge, Button, Card, Empty, Failed, Notice, PageTitle, Sheet, Skeleton, Tabs, ask, useLoad } from '../../components/ridemate/ui';
import { OPEN_PAYMENT, driverTotals, getMyRidePayments, getPayoutAccount, rupees, showUpiToPassengers, sumOf } from '../../services/ridePaymentService';
import { formatDate } from '../../utils/rideFormat';
import { BRAND } from '../../config/brand';

const OPEN = OPEN_PAYMENT;
const PAID = ['paid', 'payout_due', 'payout_done', 'fee_kept', 'on_hold'];
const owesDriver = (r) => r.share_state === 'due' && !r.disputed;
const sum = sumOf;
const passengerState = (r) => (owesDriver(r) ? ['Pay your driver', 'amber'] : r.share_state === 'sent' ? ['Driver has to confirm', 'blue'] : r.disputed && OPEN.includes(r.state) ? ['Being checked', 'amber'] : OPEN.includes(r.state) ? (r.state === 'unpaid' ? ['To pay', 'amber'] : ['Not completed', 'amber'])
  : { refund_due: ['Refund on its way', 'blue'], refunded: ['Refunded', 'grey'] }[r.state] ?? ['Paid', 'green']);
const driverState = (r) => (r.share_state && !r.disputed ? { due: ['Passenger has not paid you yet', 'amber'], sent: ['Did it arrive? Please answer', 'amber'], received: ['You confirmed it', 'green'] }[r.share_state] : r.disputed && r.state !== 'payout_done' ? ['Being checked', 'amber'] : OPEN.includes(r.state) ? ['Passenger has not paid yet', 'grey']
  : { payout_due: [`${BRAND} sends it to you`, 'blue'], payout_done: ['Sent to you', 'green'], fee_kept: ['Nothing due', 'grey'], on_hold: ['Being checked', 'amber'], refund_due: ['Goes back to the passenger', 'grey'], refunded: ['Went back to the passenger', 'grey'] }[r.state] ?? ['Paid by the passenger', 'blue']);

function Receipt({ r, onClose }) {
  return (
    <Sheet open title="Payment receipt" onClose={onClose} footer={<Button className="flex-1" icon={Printer} onClick={() => window.print()}>Print or save as PDF</Button>}>
      <div className="rm-receipt space-y-4 text-sm">
        <div><p className="font-display text-lg font-bold text-ink">{BRAND} RideMate</p><p className="text-slate-600">Receipt for a shared ride. This is not a tax invoice.</p></div>
        {r.test ? <Notice title="Sandbox: this was a test">No real money moved.</Notice> : null}
        <Lines rows={[['Booking', r.booking_reference], ['Ride', r.ride_reference], ['Date of the ride', formatDate(r.departure_at)], ['Route', `${r.from} to ${r.to}`], ['Seats', r.seats], ['Driver', r.driver], ['Paid on', r.paid_at ? formatDate(r.paid_at) : ''], ['Paid with', r.method ? `Razorpay, ${r.method}` : 'Razorpay'], ['Payment ID', <span key="id" className="break-all">{r.payment_id}</span>]]} />
        <Lines rows={[r.timing === 'direct' ? null : ['Fuel share, passed on to the driver', rupees(r.share_paise)], ['Platform fee', rupees(r.platform_fee_paise)], ['Fixed fee', rupees(r.transaction_fee_paise)], r.tax_paise ? ['Tax on the fees', rupees(r.tax_paise)] : null]} total={['Total paid', rupees(r.amount_paise)]} />
        {r.timing === 'direct' ? <p className="text-slate-700">The fuel share of {rupees(r.share_paise)} is not part of this receipt. It goes straight from you to the driver.</p> : null}
        {r.refunded_paise ? <Lines rows={[['Refunded', rupees(r.refunded_paise)]]} /> : null}
        <p className="text-slate-600">{TOLL}</p>
      </div>
    </Sheet>
  );
}

function Totals({ rows }) {
  return <dl className="rm-card mb-5 flex flex-wrap gap-y-3 py-4">{rows.map(([k, v]) => <div key={k} className="min-w-[33%] flex-1 border-slate-200 px-4 [&:not(:first-child)]:border-l"><dt className="text-[13px] text-slate-600">{k}</dt><dd className="text-lg font-extrabold tabular-nums text-ink sm:text-xl">{rupees(v)}</dd></div>)}</dl>;
}

// A driver can take back at any time what was agreed when offering a ride.
function ShownUpi() {
  const [account, setAccount] = useState(null);
  const load = useCallback(() => getPayoutAccount().then(setAccount), []);
  useEffect(() => { load(); }, [load]);
  if (!account?.shown_to_passengers_at) return null;
  async function stop() {
    const sure = await ask({ title: 'Stop showing your UPI ID?', text: 'Passengers who still owe you a share can then no longer pay you from the booking page. You are asked again when you offer a ride with a fuel share.', confirm: 'Stop showing', danger: true });
    if (sure === null) return;
    const { error } = await showUpiToPassengers(false);
    if (error) toast.error(error); else { toast.success('Passengers no longer see it'); load(); }
  }
  return <Card className="mt-5" title="Your UPI ID" text={`Passengers of a completed ride see ${account.upi_hint} (${account.account_name}) in full, so that they can pay you.`}><Button small variant="secondary" onClick={stop}>Stop showing it</Button></Card>;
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
    ? driverTotals(real)
    : [['To pay', sum(real.filter((r) => OPEN.includes(r.state) && !r.disputed), 'amount_paise') + sum(real.filter(owesDriver), 'share_paise')], ['Paid', sum(real.filter((r) => PAID.includes(r.state)), 'amount_paise')], ['Refunded', sum(real, 'refunded_paise')]];
  return (
    <>
      <PageTitle title="Payments" text={driver ? 'What your passengers pay towards the fuel, and what has reached you.' : 'What you owe and paid for your shared rides.'} />
      <Tabs label="Show payments as" value={role} onChange={(id) => setParams(id === 'driver' ? { as: 'driver' } : {}, { replace: true })} items={[{ id: 'passenger', label: 'As a passenger' }, { id: 'driver', label: 'As a driver' }]} />
      {loading ? <Skeleton n={3} /> : error ? <Failed message={error} onRetry={reload} /> : !list.length ? (
        <Empty icon={Wallet} title={driver ? 'No shares yet' : 'Nothing to pay'} text={driver ? 'When a ride with a fuel share is completed, you see here what comes back to you.' : 'Your shared rides with something to pay appear here.'} />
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
                  {driver ? null : <p className="mt-2 text-sm text-slate-600">{r.timing === 'direct' ? `${rupees(r.share_paise)} fuel share, paid to the driver. Our part: ` : `${rupees(r.share_paise)} fuel share, `}{rupees(r.platform_fee_paise)} platform fee, {rupees(r.transaction_fee_paise)} fixed fee{r.tax_paise ? `, ${rupees(r.tax_paise)} tax` : ''}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {due || (!driver && owesDriver(r)) ? <Button small to={link}>{due ? 'Pay now' : `Pay driver ${rupees(r.share_paise)}`}</Button> : null}
                    {driver && r.share_state === 'sent' && !r.disputed ? <Button small to={link}>Answer</Button> : null}
                    {!driver && r.payment_id ? <Button small variant="secondary" icon={ReceiptIndianRupee} onClick={() => setReceipt(r)}>Receipt</Button> : null}
                    <Button small variant="quiet" to={link}>Open booking</Button>
                  </div>
                </Card>
              );
            })}
          </ul>
        </>
      )}
      {driver ? <ShownUpi /> : null}
      {receipt ? <Receipt r={receipt} onClose={() => setReceipt(null)} /> : null}
    </>
  );
}
