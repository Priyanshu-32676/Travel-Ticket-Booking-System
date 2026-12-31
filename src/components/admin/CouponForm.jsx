import { useState } from 'react';
import toast from 'react-hot-toast';
import { saveCoupon } from '../../services/couponService';
import { AUDIENCES, fromIndiaInput, toIndiaInput } from '../../utils/offers';
import { Sheet } from '../ridemate/ui';
import { Choice, Services, Text, Tick } from './fields';

const paise = (v) => (v === '' || v == null ? null : Math.round(Number(v) * 100));
const rupee = (v) => (v == null ? '' : String(v / 100));
const number = (v) => (v === '' || v == null ? null : Number(v));
const start = (c) => ({
  code: c.code ?? '', name: c.name ?? '', terms: c.terms ?? '', kind: c.kind ?? 'fixed', value: rupee(c.value_paise), percent: c.percent ?? '', most: rupee(c.max_discount_paise), from: c.min_amount_paise ? rupee(c.min_amount_paise) : '',
  starts: toIndiaInput(c.starts_at ?? new Date()), ends: toIndiaInput(c.ends_at), uses: c.max_uses ?? '', each: c.max_uses_each ?? 1, audience: c.audience ?? 'all', people: (c.people ?? []).join('\n'),
  services: c.services ?? ['Train', 'Flight'], routeFrom: c.route_from ?? '', routeTo: c.route_to ?? '', funding: c.funding ?? 'fee', budget: rupee(c.budget_paise),
  isPublic: c.is_public ?? true, automatic: c.is_automatic ?? false, combine: c.can_combine ?? false,
});

export default function CouponForm({ coupon, onClose, onSaved }) {
  const [f, setF] = useState(() => start(coupon));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const isNew = !coupon.id; const percent = f.kind === 'percent'; const budget = f.funding === 'budget';

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const { data, error: failed } = await saveCoupon({
      id: coupon.id ?? null, code: f.code, name: f.name, terms: f.terms, kind: f.kind, value_paise: percent ? null : paise(f.value), percent: percent ? number(f.percent) : null, max_discount_paise: percent ? paise(f.most) : null, min_amount_paise: paise(f.from) ?? 0,
      starts_at: fromIndiaInput(f.starts), ends_at: fromIndiaInput(f.ends), max_uses: number(f.uses), max_uses_each: number(f.each) ?? 1, audience: f.audience, ...(f.audience === 'selected' ? { people: f.people.split(/[\s,;]+/) } : {}),
      services: f.services, route_from: f.routeFrom, route_to: f.routeTo, funding: f.funding, budget_paise: budget ? paise(f.budget) : null, is_public: f.isPublic, is_automatic: f.automatic, can_combine: f.combine, is_active: coupon.is_active ?? false,
    });
    setBusy(false);
    if (failed) { setError(failed); return; }
    if (data.unknown?.length) toast.error(`No account found for: ${data.unknown.join(', ')}`, { duration: 9000 });
    toast.success(isNew ? 'Coupon saved. It is off until you turn it on.' : 'Coupon saved.');
    onSaved();
  }
  return (
    <Sheet open wide title={isNew ? 'New coupon' : `Coupon ${coupon.code}`} onClose={onClose} footer={<><button type="submit" form="coupon-form" disabled={busy} className="btn-primary">{busy ? 'Saving...' : 'Save coupon'}</button><button type="button" onClick={onClose} className="btn-secondary">Cancel</button></>}>
      <form id="coupon-form" onSubmit={submit} className="space-y-6">
        {error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Text label="Code" required minLength={4} maxLength={20} pattern="[A-Za-z0-9]{4,20}" value={f.code} onChange={(e) => set('code')(e.target.value.toUpperCase())} hint="4 to 20 letters and digits" />
          <Text label="Name" required maxLength={60} value={f.name} onChange={set('name')} hint="Customers read this" />
          <Choice label="Kind" value={f.kind} onChange={set('kind')} options={{ fixed: 'Fixed amount', percent: 'Percentage' }} />
          {percent ? <Text label="Percent" required type="number" min="1" max="100" step="0.01" value={f.percent} onChange={set('percent')} /> : <Text label="Discount in ₹" required type="number" min="1" step="0.01" value={f.value} onChange={set('value')} />}
          {percent ? <Text label="Largest discount in ₹" required={budget} type="number" min="1" step="0.01" value={f.most} onChange={set('most')} hint={budget ? '' : 'Empty: no limit within the fee'} /> : null}
          <Text label="Smallest booking amount in ₹" type="number" min="0" step="0.01" value={f.from} onChange={set('from')} hint="Empty: every amount" />
        </div>
        <Services value={f.services} onChange={set('services')} legend="Valid for" />
        <div className="space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200">
          <Choice label="What becomes cheaper" value={f.funding} onChange={set('funding')} options={{ fee: 'Only our own fee (recommended)', budget: 'The total price, paid from a budget' }} hint={budget ? 'The part above our fee is a real cost for you. The coupon stops when the budget is used up. On RideMate it still lowers only the platform fee.' : 'Ticket price and driver share stay as they are, so no booking makes a loss.'} />
          {budget ? <Text label="Budget in ₹" required type="number" min="1" step="0.01" value={f.budget} onChange={set('budget')} /> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Text label="Starts (Indian time)" required type="datetime-local" value={f.starts} onChange={set('starts')} /><Text label="Ends (Indian time)" required type="datetime-local" value={f.ends} onChange={set('ends')} />
          <Text label="Uses in total" type="number" min="1" value={f.uses} onChange={set('uses')} hint="Empty: no limit" /><Text label="Uses for each customer" required type="number" min="1" max="100" value={f.each} onChange={set('each')} />
          <Text label="From (optional)" maxLength={80} value={f.routeFrom} onChange={set('routeFrom')} hint="Only for journeys from this place" /><Text label="To (optional)" maxLength={80} value={f.routeTo} onChange={set('routeTo')} />
        </div>
        <Choice label="Who can use it" value={f.audience} onChange={set('audience')} options={AUDIENCES} />
        {f.audience === 'selected' ? <Text long label="E-mail addresses of these customers" value={f.people} onChange={set('people')} hint="One in each line. They need an account." /> : null}
        <div className="space-y-3">
          <Tick label="Show on the Offers page" text="Otherwise only people who know the code can use it." checked={f.isPublic} onChange={set('isPublic')} />
          <Tick label="Apply by itself" text="Added when a quotation is sent or a ride can be paid. The customer can remove it." checked={f.automatic} onChange={set('automatic')} />
          <Tick label="Can be used with one other coupon" text="Both coupons need this. Normally one booking has one coupon." checked={f.combine} onChange={set('combine')} />
        </div>
        <Text long label="Terms (optional)" maxLength={600} value={f.terms} onChange={set('terms')} />
      </form>
    </Sheet>
  );
}
