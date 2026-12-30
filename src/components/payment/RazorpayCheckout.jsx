import { useEffect, useState } from 'react';
import { AlertCircle, Clock, XCircle } from 'lucide-react';
import { openRazorpayCheckout, refreshRazorpayPayment } from '../../services/razorpayService';

const storageKey = id => 'checkout-feedback:' + id;
function readFeedback(id) {
  try { return JSON.parse(sessionStorage.getItem(storageKey(id)) || 'null'); }
  catch { return null; }
}
function saveFeedback(id, value) {
  try {
    if (value) sessionStorage.setItem(storageKey(id), JSON.stringify(value));
    else sessionStorage.removeItem(storageKey(id));
  } catch { /* Storage may be disabled. */ }
}

export default function RazorpayCheckout({ bookingId, quotationId, onUpdate, onVerified, gatewayOrderState }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(() => readFeedback(bookingId) ||
    (['creating', 'ready'].includes(gatewayOrderState) ? { type: 'pending' } : null));

  useEffect(() => {
    if (feedback?.type !== 'pending') return;
    let active = true, running = false;
    async function poll() {
      if (running) return;
      running = true;
      try {
        const result = await refreshRazorpayPayment(bookingId);
        if (!active) return;
        if (result.status === 'payment_verified') {
          saveFeedback(bookingId, null);
          (onVerified || onUpdate)();
        } else if (result.status === 'unpaid') {
          const value = { type: 'cancelled', message: 'No captured payment was found. You can resume checkout.' };
          saveFeedback(bookingId, value);
          setFeedback(value);
        }
      } catch { /* Keep the payment pending until its status can be checked. */ }
      finally { running = false; }
    }
    const timer = setInterval(poll, 8000);
    return () => { active = false; clearInterval(timer); };
  }, [bookingId, feedback?.type, onUpdate, onVerified]);

  function report(value) {
    setFeedback(value);
    saveFeedback(bookingId, value);
  }

  async function refresh() {
    setBusy(true);
    try {
      const result = await refreshRazorpayPayment(bookingId);
      if (result.status === 'payment_verified') {
        saveFeedback(bookingId, null);
        (onVerified || onUpdate)();
      } else if (result.status === 'unpaid') {
        report({ type: 'cancelled', message: 'No captured payment was found. You can resume checkout.' });
        onUpdate();
      } else {
        report({ type: 'pending' });
      }
    } catch {
      report({ type: 'pending', message: 'Unable to confirm payment status. Please refresh again before paying.' });
    } finally { setBusy(false); }
  }

  async function pay() {
    if (busy || !quotationId || feedback?.type === 'pending') return;
    setBusy(true);
    report(null);
    let failed = false;
    try {
      await openRazorpayCheckout({
        bookingId, quotationId,
        onVerifying: () => report({ type: 'pending' }),
        onDismiss: () => {
          setBusy(false);
          if (!failed) report({ type: 'cancelled' });
        },
        onFailure: message => {
          failed = true;
          report({ type: /qr.*expir|expir.*qr/i.test(message) ? 'expired' : 'failed', message: String(message).slice(0, 240) });
          // Checkout may remain open for another attempt.
        },
        onResult: (verified, reason) => {
          setBusy(false);
          if (verified) {
            saveFeedback(bookingId, null);
            (onVerified || onUpdate)();
          } else {
            report({ type: 'pending', ...(reason === 'verification_failed' ? {
              message: 'Payment verification failed. Refresh payment status before trying again.',
            } : {}) });
          }
        },
      });
    } catch (error) {
      setBusy(false);
      report({ type: 'error', message: error.message });
    }
  }

  const Icon = feedback?.type === 'pending' ? Clock : feedback?.type === 'cancelled' ? XCircle : AlertCircle;
  const title = { failed: 'Payment Failed', expired: 'Payment QR Expired', cancelled: 'Payment Not Completed', pending: 'Payment Processing', error: 'Unable to Open Payment' }[feedback?.type];
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      {feedback && <div role={feedback.type === 'failed' || feedback.type === 'error' ? 'alert' : 'status'}
        className={'motion-enter flex gap-3 rounded-md border p-3 text-sm ' + (feedback.type === 'failed' || feedback.type === 'error'
          ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-950')}>
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div><p className="font-semibold">{title}</p>
          <p className="mt-1">{feedback.message || (feedback.type === 'pending'
            ? 'Your payment is being verified. Please do not make another payment until the current transaction status is confirmed.'
            : 'Your booking remains unpaid until payment is verified.')}</p></div>
      </div>}
      {!feedback && <p className="text-sm text-slate-700">Pay securely using Razorpay Checkout. Your booking advances after payment verification.</p>}
      <div className="flex flex-wrap gap-2">
        {feedback?.type !== 'pending' && <button type="button" className="btn-primary" disabled={busy || !quotationId} onClick={pay}>
          {busy ? 'Checkout open…' : feedback ? 'Retry Payment' : 'Pay with Razorpay'}
        </button>}
        {feedback && !busy && <a className="btn-secondary" href="#booking-summary">Back to Booking</a>}
        <button type="button" className="btn-secondary" onClick={refresh} disabled={busy}>Refresh payment status</button>
      </div>
    </div>
  );
}
