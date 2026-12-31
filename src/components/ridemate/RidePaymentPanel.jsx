import { Fragment, useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { checkRidePayment, getRideBookingPayment, payRideShare, rupees } from '../../services/ridePaymentService';
import { Button, Card, CheckList, Notice, everyPoint } from './ui';
import { consentPoints } from '../../content/ridemate/consent';

const POINTS = consentPoints('payment');

const PASSENGER = {
  paid: 'Paid. You can now get your start code.',
  payout_due: 'Paid.', payout_done: 'Paid.',
  on_hold: 'You were marked as a no-show. YatraSetu is checking whether to refund you.',
  refund_due: 'This booking is closed. YatraSetu will refund you to your original payment method.',
  refunded: 'Refunded to your original payment method.',
};
const DRIVER = {
  unpaid: 'The passenger has not paid yet. They need to pay before they get a start code.',
  paid: 'Paid. YatraSetu sends it to your UPI ID after the ride is completed.',
  payout_due: 'The passenger has paid. YatraSetu will send this to your UPI ID.',
  payout_done: 'Sent to your UPI ID.',
  on_hold: 'YatraSetu is checking this no-show before the money is sent or refunded.',
  refund_due: 'This booking is closed. The passenger will be refunded.',
  refunded: 'Refunded to the passenger.',
};

export default function RidePaymentPanel({ booking, onPaid }) {
  const [payment, setPayment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [ticked, setTicked] = useState([]);
  const { id, role, status } = booking;

  const load = useCallback(async () => {
    const { data } = await getRideBookingPayment(id);
    setPayment(data);
    return data;
  }, [id]);
  useEffect(() => { load(); }, [load, status]);

  if (!payment?.amount_paise) return null;
  const after = payment.timing !== 'before';
  const open = ['unpaid', 'creating', 'ready'].includes(payment.state);
  const driver = role === 'driver';
  const canCheck = !driver && open && (payment.state !== 'unpaid' || Boolean(notice));
  const canPay = !driver && open && payment.enabled && (after ? status === 'COMPLETED' : ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status));

  async function finish(result) {
    setBusy(false);
    if (result.error) { setNotice(result.error); return; }
    if (result.status === 'paid') { setNotice(''); toast.success('Payment received'); await load(); onPaid?.(); return; }
    setNotice(result.status === 'pending' ? 'Your payment is being checked. Please do not pay again yet.' : 'Payment was not completed.');
  }
  async function pay() { setBusy(true); setNotice(''); finish(await payRideShare(id)); }
  async function check() {
    setBusy(true);
    const { data, error } = await checkRidePayment(id);
    finish(error ? { error } : data);
  }

  const ahead = ['REQUESTED', 'CONFIRMED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(status);
  let text = (driver ? DRIVER : PASSENGER)[open ? 'unpaid' : payment.state];
  const over = status === 'COMPLETED';
  if (driver && open && !ahead && !over) text = 'The ride did not take place, so nothing is due.';
  else if (driver && open && after) {
    if (!over) text = 'The passenger pays YatraSetu after the ride. Then YatraSetu sends your share to your UPI ID.';
    else text = payment.enabled ? 'Ride completed. The passenger has not paid yet. YatraSetu sends your share after the payment.' : 'Ride completed. Payments are paused at the moment, so the passenger cannot pay yet.';
  } else if (!driver && open) {
    if (canPay) text = after ? 'Your ride is complete. Please pay the total now. If something was wrong with the ride, question the booking first.' : 'Pay now to get your start code. You are refunded in full if the ride is cancelled.';
    else if (after && ahead) text = 'You pay this after the ride. Nothing is charged now.';
    else if (after && over) text = 'Payments are paused at the moment. You can pay here when they are open again.';
    else if (status === 'REQUESTED') text = 'You pay only after the driver accepts.';
    else if (!payment.enabled && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status)) text = 'Payments are paused. You do not need to pay in the app for this ride.';
    else text = payment.state === 'unpaid' ? 'Nothing was charged in the app.' : 'No payment has reached us for this booking. If money was deducted, check the payment status.';
  }

  return (
    <Card title={driver ? 'Petrol and toll share' : 'Ride payment'} action={<strong className="font-display text-xl text-ink">{rupees(payment.amount_paise)}</strong>}>
      {payment.test ? <Notice className="mb-3" title="Sandbox: this is a test">No real money moves. Pay with a Razorpay test card or test UPI only.</Notice> : null}
      <p className="text-sm text-slate-700">{text}</p>
      {!driver && payment.share_paise < payment.amount_paise ? (
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm text-slate-700">
          {[['Petrol and toll share, for the driver', payment.share_paise], ['Platform fee', payment.platform_fee_paise], ['Transaction fee', payment.transaction_fee_paise]].map(([label, paise]) => (paise ? <Fragment key={label}><dt>{label}</dt><dd className="text-right font-semibold text-ink">{rupees(paise)}</dd></Fragment> : null))}
        </dl>
      ) : null}
      {payment.payout_utr ? <p className="mt-1 text-sm text-slate-700">UTR <strong className="text-ink">{payment.payout_utr}</strong></p> : null}
      {notice ? <Notice tone="amber" role="status" className="mt-3">{notice}</Notice> : null}
      {canPay ? <div className="mt-4"><CheckList points={POINTS} ticked={ticked} onChange={setTicked} label="Before you pay" /></div> : null}
      {canPay || canCheck ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {canPay ? <Button busy={busy} disabled={!everyPoint(POINTS, ticked)} onClick={pay}>{busy ? 'Please wait…' : `Pay ${rupees(payment.amount_paise)} with Razorpay`}</Button> : null}
          {canCheck ? <Button variant="secondary" disabled={busy} onClick={check}>Check payment status</Button> : null}
        </div>
      ) : null}
    </Card>
  );
}
