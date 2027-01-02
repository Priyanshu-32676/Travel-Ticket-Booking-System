import { useEffect, useState } from 'react';
import { Download, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import Done from '../look/Done';
import { supabase } from '../../lib/supabase';
import { getReceiptUrl } from '../../services/digitalReceiptService';
import { formatCurrency, formatIndiaDateTime, getBookingStatusMeta } from '../../utils/formatters';

export async function openReceipt(id, download = false) {
  const { url, error } = await getReceiptUrl(id, download);
  if (!url) { toast.error(error || 'Receipt unavailable.'); return; }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
}

// Shown only for a payment the server has confirmed: PaymentSuccessPage and the booking page read that from the database.
export default function PaymentSuccess({ booking }) {
  const payment = booking.payment;
  const [receipt, setReceipt] = useState(payment.receipt);
  useEffect(() => {
    if (!receipt || receipt.generation_state === 'ready' || !supabase) return;
    let active = true;
    async function check() {
      const { data } = await supabase.from('payment_receipts')
        .select('id,receipt_number,generation_state').eq('payment_id', payment.id)
        .not('receipt_number', 'is', null).maybeSingle();
      if (active && data) setReceipt(data);
    }
    const timer = setInterval(check, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [payment.id, receipt?.generation_state]);
  return <section className="card-surface overflow-hidden animate-page-fade" aria-label="Payment confirmation">
    <Done type={(booking.travelType || 'train').toLowerCase()} title="Payment Successful" heading="h2"><p className="v-done-sum">{formatCurrency(payment.amount, payment.currency)}</p><p className="mx-auto mt-2 max-w-xl text-slate-600">Your payment has been received successfully. Our team will process your booking and notify you once your ticket is confirmed.</p></Done>
    <div className="space-y-5 p-5 pt-0 sm:p-7 sm:pt-0">
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3 sm:p-5">
      {[
        ['Amount paid', formatCurrency(payment.amount, payment.currency)],
        ['Booking reference', booking.reference],
        ['Payment reference', payment.utrNumber],
        ['Payment date', formatIndiaDateTime(payment.paidAt || payment.verifiedAt)],
        ['Payment method', payment.method || 'Unavailable'],
        ['Receipt number', receipt?.receipt_number || 'Being prepared'],
        ['Booking status', getBookingStatusMeta(booking.status).label],
      ].map(([label, value]) => <div key={label}><dt className="text-slate-500">{label}</dt><dd className="mt-1 break-words font-medium text-slate-900">{value || 'Unavailable'}</dd></div>)}
    </dl>
    {receipt && receipt.generation_state !== 'ready' && <p role="status" className="text-sm text-slate-600">Your payment is successful. Your digital receipt is being prepared.</p>}
    {!receipt && <p className="text-sm text-slate-600">A digital receipt is unavailable for this earlier payment. Contact support if you need assistance.</p>}
    {payment.refundState && <p className="text-sm text-slate-600">Refund status: {payment.refundState === 'partial' ? 'Partially refunded' : payment.refundState}</p>}
    {payment.refundLastState === 'failed' && <p role="status" className="text-sm text-red-800">A refund attempt failed. Contact support for help.</p>}
    <div className="flex flex-wrap gap-2">
      {receipt?.generation_state === 'ready' && <>
        <button className="btn-primary" onClick={() => openReceipt(receipt.id, true)}><Download className="h-4 w-4" /> Download Receipt</button>
        <button className="btn-secondary" onClick={() => openReceipt(receipt.id)}><Eye className="h-4 w-4" /> View Receipt</button>
      </>}
      <Link className="btn-secondary" to={'/customer/bookings/' + booking.id}>View Booking</Link>
      <Link className="btn-secondary" to="/customer">Go to Dashboard</Link>
    </div>
    </div>
  </section>;
}
