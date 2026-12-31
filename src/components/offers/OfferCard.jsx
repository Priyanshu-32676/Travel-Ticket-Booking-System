import { useState } from 'react';
import { BadgePercent, Check, Copy } from 'lucide-react';
import { rupees } from '../../services/ridePaymentService';
import { offerDay, offerTerms, offerTitle } from '../../utils/offers';

// A coupon as a ticket: what it gives on the left, the code on the stub.
export default function OfferCard({ offer: o, onUse, busy }) {
  const [copied, setCopied] = useState(false);
  const off = Boolean(o.problem);
  async function copy() {
    try { await navigator.clipboard.writeText(o.code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* The code can still be read and typed. */ }
  }
  return (
    <article className={`coupon ${off ? 'opacity-70' : ''}`}>
      <div className="min-w-0 flex-1 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-action-50 text-action-700"><BadgePercent className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0"><h3 className="font-display text-lg font-bold leading-snug text-ink">{offerTitle(o)}</h3><p className="text-sm text-slate-600">{o.name}</p></div>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium text-slate-700">{offerTerms(o).map((t) => <li key={t} className="rounded-full bg-slate-100 px-2.5 py-1">{t}</li>)}</ul>
        {o.terms ? <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{o.terms}</p> : null}
        <p className="mt-3 text-sm text-slate-600">Until {offerDay(o.ends_at)}</p>
        {off ? <p className="mt-1 text-sm font-semibold text-amber-800">{o.problem}</p> : null}
      </div>
      <div className="coupon-stub flex items-center justify-between gap-3 p-4 sm:w-44 sm:flex-col sm:justify-center">
        <strong className="font-mono text-base tracking-wider text-ink">{o.code}</strong>
        {onUse ? <button type="button" className="btn-primary min-h-[44px] px-4 py-2" disabled={busy} onClick={() => onUse(o.code)}>Use{o.discount_paise ? `, save ${rupees(o.discount_paise)}` : ''}</button>
          : o.automatic ? <span className="text-sm font-semibold text-emerald-700">Applied by itself</span>
            : <button type="button" onClick={copy} className="btn-secondary min-h-[44px]">{copied ? <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}<span aria-live="polite">{copied ? 'Copied' : 'Copy code'}</span></button>}
      </div>
    </article>
  );
}
