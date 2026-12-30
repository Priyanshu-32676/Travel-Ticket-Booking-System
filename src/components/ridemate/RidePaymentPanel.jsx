import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { checkRidePayment, getRideBookingPayment, payRideShare, rupees } from '../../services/ridePaymentService';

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
  payout_due: 'Ride completed. YatraSetu will send this to your UPI ID.',
  payout_done: 'Sent to your UPI ID.',
  on_hold: 'YatraSetu is checking this no-show before the money is sent or refunded.',
  refund_due: 'This booking is closed. The passenger will be refunded.',
  refunded: 'Refunded to the passenger.',
};

export default function RidePaymentPanel({ booking, onPaid }) {
  const [payment, setPayment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const { id, role, status } = booking;

  const load = useCallback(async () => {
    const { data } = await getRideBookingPayment(id);
    setPayment(data);
    return data;
  }, [id]);
  useEffect(() => { load(); }, [load, status]);

  if (!payment?.amount_paise) return null;
  const open = ['unpaid', 'creating', 'ready'].includes(payment.state);
  const driver = role === 'driver';
  const canCheck = !driver && open && (payment.state !== 'unpaid' || Boolean(notice));
  const canPay = !driver && open && payment.enabled && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status);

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

  let text = (driver ? DRIVER : PASSENGER)[open ? 'unpaid' : payment.state];
  if (!driver && open) {
    if (status === 'REQUESTED') text = 'You pay only after the driver accepts.';
    else if (canPay) text = 'Pay now to get your start code. You are refunded in full if the ride is cancelled.';
    else if (!payment.enabled && ['CONFIRMED', 'DRIVER_ARRIVED'].includes(status)) text = 'Payments are paused. You do not need to pay in the app for this ride.';
    else text = payment.state === 'unpaid' ? 'Nothing was charged in the app.' : 'No payment has reached us for this booking. If money was deducted, check the payment status.';
  }

  return (
    <section className="card-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold text-ink">Petrol and toll share</h2>
        <strong className="text-lg text-ink">{rupees(payment.amount_paise)}</strong>
      </div>
      <p className="mt-2 text-sm text-slate-700">{text}</p>
      {payment.payout_utr ? <p className="mt-1 text-sm text-slate-700">UTR <span className="font-mono">{payment.payout_utr}</span></p> : null}
      {notice ? <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{notice}</p> : null}
      {canPay || canCheck ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {canPay ? <button type="button" disabled={busy} onClick={pay} className="btn-primary">{busy ? 'Please wait…' : `Pay ${rupees(payment.amount_paise)} with Razorpay`}</button> : null}
          {canCheck ? <button type="button" disabled={busy} onClick={check} className="btn-secondary">Check payment status</button> : null}
        </div>
      ) : null}
    </section>
  );
}
