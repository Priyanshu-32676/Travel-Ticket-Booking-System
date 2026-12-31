import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { checkRidePayment, getRideBookingPayment, payRideShare, rupees } from '../../services/ridePaymentService';
import { FareDetails, Lines, TOLL } from './RideFare';
import { Button, Card, CheckList, Notice, everyPoint } from './ui';
import CouponBox from '../offers/CouponBox';
import { consentPoints } from '../../content/ridemate/consent';
import { BRAND } from '../../config/brand';

const POINTS = consentPoints('payment');

const PASSENGER = {
  paid: 'Paid. You can now get your start code.',
  payout_due: 'Paid.', payout_done: 'Paid.',
  on_hold: `You were marked as a no-show. ${BRAND} is checking whether to refund you.`,
  refund_due: `This booking is closed. ${BRAND} will refund you to your original payment method.`,
  refunded: 'Refunded to your original payment method.',
};
const DRIVER = {
  unpaid: 'The passenger has not paid yet. They need to pay before they get a start code.',
  paid: `Paid. ${BRAND} sends it to your UPI ID after the ride is completed.`,
  payout_due: `The passenger has paid. ${BRAND} will send this to your UPI ID.`,
  payout_done: 'Sent to your UPI ID.',
  on_hold: `${BRAND} is checking this no-show before the money is sent or refunded.`,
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
  const canPay = !driver && open && payment.enabled && !payment.disputed && (after ? status === 'COMPLETED' : ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status));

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
    if (!over) text = `The passenger pays ${BRAND} after the ride. Then ${BRAND} sends your share to your UPI ID.`;
    else text = payment.enabled ? `Ride completed. The passenger has not paid yet. ${BRAND} sends your share after the payment.` : 'Ride completed. Payments are paused at the moment, so the passenger cannot pay yet.';
  } else if (!driver && open) {
    if (canPay) text = after ? 'Your ride is complete. Please pay the total now. If something was wrong with the ride, question the booking first.' : 'Pay now to get your start code. You are refunded in full if the ride is cancelled.';
    else if (after && ahead) text = 'You pay this after the ride. Nothing is charged now.';
    else if (after && over) text = 'Payments are paused at the moment. You can pay here when they are open again.';
    else if (status === 'REQUESTED') text = 'You pay only after the driver accepts.';
    else if (!payment.enabled && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status)) text = 'Payments are paused. You do not need to pay in the app for this ride.';
    else text = payment.state === 'unpaid' ? 'Nothing was charged in the app.' : 'No payment has reached us for this booking. If money was deducted, check the payment status.';
  }

  if (open && over && payment.disputed) text = driver ? 'This booking is being checked. The passenger pays when that is decided.' : 'We are checking this booking. You can pay when that is decided. Nothing is due until then.';
  const lower = payment.final && payment.agreed_paise > payment.share_paise;
  const now = open && ahead && payment.share_now_paise != null && payment.share_now_paise < payment.share_paise ? payment.share_now_paise : null;

  return (
    <Card title={driver ? 'Fuel share' : 'Ride payment'} action={<span className="shrink-0 text-right">{open && ahead ? <span className="block text-xs text-slate-600">At most</span> : null}<strong className="font-display text-xl text-ink">{rupees(payment.amount_paise)}</strong></span>}>
      {payment.test ? <Notice className="mb-3" title="Sandbox: this is a test">No real money moves. Pay with a Razorpay test card or test UPI only.</Notice> : null}
      <p className="text-sm text-slate-700">{text}</p>
      {!driver && payment.share_paise < payment.amount_paise ? (
        <div className="mt-3"><Lines rows={[['Fuel share, for the driver', payment.share_paise], ['Platform fee', payment.platform_fee_paise], ['Coupon discount', -(payment.discount_paise ?? 0)], ['Fixed fee', payment.transaction_fee_paise], ['Tax on the fees', payment.tax_paise]].filter(([, paise]) => paise).map(([l, paise]) => [l, paise < 0 ? `-${rupees(-paise)}` : rupees(paise)])} /></div>
      ) : null}
      {now ? <p className="mt-3 text-sm text-slate-700">With the people booked now, the fuel share would be <strong className="text-ink">{rupees(now)}</strong> instead of {rupees(payment.share_paise)}. The final amount is worked out after the ride.</p> : null}
      {lower ? <p className="mt-3 text-sm text-slate-700">{rupees(payment.agreed_paise)} was agreed. More people shared the cost, so the final fuel share is <strong className="text-ink">{rupees(payment.share_paise)}</strong>.</p> : null}
      {payment.fare ? <div className="mt-3"><FareDetails fare={payment.fare} share={payment.seat_paise ?? payment.fare.max_paise} /></div> : <p className="mt-3 text-sm text-slate-600">{TOLL}</p>}
      {payment.payout_utr ? <p className="mt-1 text-sm text-slate-700">UTR <strong className="text-ink">{payment.payout_utr}</strong></p> : null}
      {canPay ? <div className="mt-4"><CouponBox bookingId={id} onChange={load} /></div> : null}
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
