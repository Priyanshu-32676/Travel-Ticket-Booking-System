import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { BadgePercent, X } from 'lucide-react';
import { applyCoupon, getBookingOffers, removeCoupon } from '../../services/couponService';
import { rupees } from '../../services/ridePaymentService';
import { Sheet, useLoad } from '../ridemate/ui';
import OfferCard from './OfferCard';

// The coupon of one booking, before it is paid. onChange loads the new price.
export default function CouponBox({ bookingId, onChange }) {
  const { data, reload } = useLoad(useCallback(() => getBookingOffers(bookingId), [bookingId]));
  const [code, setCode] = useState('');
  const [list, setList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!data || (!data.open && !data.applied?.length)) return null;

  async function run(action, done) {
    setBusy(true); setError('');
    const { error: failed } = await action();
    if (failed) { setBusy(false); setError(failed); setList(false); return; }
    toast.success(done);
    setCode(''); setList(false);
    await Promise.all([reload(), onChange?.()]);
    setBusy(false);
  }
  const use = (c) => run(() => applyCoupon(bookingId, c), 'Coupon applied.');
  const ended = data.applied.some((a) => a.ended);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-ink"><BadgePercent className="h-5 w-5 text-action-700" aria-hidden="true" />Coupon</h3>
        {data.open && data.offers.length ? <button type="button" className="min-h-[36px] text-sm font-semibold text-action-700 underline underline-offset-4" onClick={() => setList(true)}>View {data.offers.length} offer{data.offers.length === 1 ? '' : 's'}</button> : null}
      </div>
      {data.applied.length ? (
        <ul className="mt-3 space-y-2">
          {data.applied.map((a) => (
            <li key={a.code} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm ring-1 ring-inset ${a.ended ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-emerald-50 text-emerald-900 ring-emerald-200'}`}>
              <span className="min-w-0"><strong className="font-mono tracking-wide">{a.code}</strong> {a.ended ? 'has ended. Remove it to continue.' : `saves you ${rupees(a.discount_paise)}`}{a.automatic && !a.ended ? <span className="block text-xs">Added for you automatically</span> : null}</span>
              {data.open ? <button type="button" disabled={busy} aria-label={`Remove coupon ${a.code}`} onClick={() => run(() => removeCoupon(bookingId), 'Coupon removed.')} className="-mr-1 inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md px-2 font-semibold hover:bg-black/5"><X className="h-4 w-4" aria-hidden="true" />Remove</button> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {data.open && !ended ? (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) use(code); }}>
          <label className="min-w-0 flex-1"><span className="sr-only">Coupon code</span><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={24} autoCapitalize="characters" autoComplete="off" spellCheck="false" placeholder={data.applied.length ? 'Another code' : 'Enter code'} className="field-input min-h-[44px] font-mono uppercase tracking-wide" /></label>
          <button type="submit" disabled={busy || !code.trim()} className="btn-brand min-h-[44px] shrink-0">{busy ? 'Please wait...' : 'Apply'}</button>
        </form>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm font-medium text-red-700">{error}</p> : null}
      <Sheet open={list} title="Offers for this booking" onClose={() => setList(false)}><div className="space-y-4">{data.offers.map((o) => <OfferCard key={o.code} offer={o} onUse={use} busy={busy} />)}</div></Sheet>
    </div>
  );
}
