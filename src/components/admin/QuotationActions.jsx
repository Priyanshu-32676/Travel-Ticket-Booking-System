import { useState } from 'react';
import toast from 'react-hot-toast';
import { extendQuotation, reviseQuotation } from '../../services/travelServices';
import { formatCurrency } from '../../utils/formatters';

const local = (hours) => { const d = new Date(Date.now() + hours * 36e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };

// What staff can still do with a quotation: throw away a draft, withdraw it because the fare changed, or give more time.
export default function QuotationActions({ quotation: q, bookingStatus, onDone }) {
  const [open, setOpen] = useState(''); // 'revise' | 'extend'
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState(() => local(24));
  const [busy, setBusy] = useState(false);
  const draft = q.status === 'draft' && bookingStatus === 'under_review';
  const waiting = (q.status === 'sent' && bookingStatus === 'quotation_sent') || (q.status === 'accepted' && ['payment_pending', 'payment_rejected'].includes(bookingStatus));
  if (!draft && !waiting) return null;

  async function run(promise, message) {
    setBusy(true);
    const { error } = await promise;
    setBusy(false);
    if (error) { toast.error(error); return; }
    toast.success(message);
    setOpen('');
    onDone();
  }
  const tab = (key, label) => <button type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? '' : key)} className="btn-secondary px-3 py-2 text-xs">{label}</button>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {tab('revise', draft ? 'Discard draft' : 'Fare changed')}
        {waiting ? tab('extend', 'Give more time') : null}
      </div>
      {open === 'revise' ? (
        <div className="motion-enter space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          {draft ? <p className="text-slate-700">The customer has not seen this draft. You can then write a new one.</p> : (
            <>
              <p className="text-slate-700">The quotation of {formatCurrency(q.totalAmount, q.currency)} closes and the customer is told that a new one is coming. This is not possible once the payment page was opened.</p>
              <label className="block"><span className="field-label">Reason for the customer</span><input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The airline raised the fare" className="field-input" /></label>
            </>
          )}
          <button type="button" disabled={busy} onClick={() => run(reviseQuotation(q.id, reason), draft ? 'Draft discarded.' : 'Quotation withdrawn. Create the new one now.')} className="btn-primary">{draft ? 'Discard' : 'Withdraw quotation'}</button>
        </div>
      ) : null}
      {open === 'extend' ? (
        <div className="motion-enter space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="text-slate-700">The price stays {formatCurrency(q.totalAmount, q.currency)}. First check that you can still book for it.</p>
          <label className="block"><span className="field-label">New end</span><input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className="field-input" /></label>
          <button type="button" disabled={busy || !until} onClick={() => run(extendQuotation(q.id, until), 'The customer has more time.')} className="btn-primary">Give more time</button>
        </div>
      ) : null}
    </div>
  );
}
