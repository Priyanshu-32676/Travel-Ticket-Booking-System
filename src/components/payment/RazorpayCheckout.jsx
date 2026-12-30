import { useState } from 'react';
import toast from 'react-hot-toast';
import { openRazorpayCheckout } from '../../services/razorpayService';

export default function RazorpayCheckout({ bookingId, quotationId, onUpdate }) {
  const [busy, setBusy] = useState(false);

  async function pay() {
    if (busy || !quotationId) return;
    setBusy(true);
    try {
      await openRazorpayCheckout({
        bookingId, quotationId,
        onDismiss: () => { setBusy(false); onUpdate(); },
        onFailure: (message) => toast.error(message),
        onResult: (verified) => {
          setBusy(false);
          if (verified) toast.success('Payment verified.');
          else toast('Payment is being checked. Refresh your booking before paying again.');
          onUpdate();
        },
      });
    } catch (error) {
      setBusy(false);
      toast.error(error.message);
      onUpdate();
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm text-slate-700">Pay securely using Razorpay Checkout.</p>
      <button type="button" className="btn-primary" disabled={busy || !quotationId} onClick={pay}>
        {busy ? 'Opening checkout...' : 'Pay with Razorpay'}
      </button>
      <button type="button" className="btn-secondary" onClick={onUpdate} disabled={busy}>Refresh payment status</button>
    </div>
  );
}
