import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { BadgePercent, Plus } from 'lucide-react';
import CouponForm from '../../components/admin/CouponForm';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import { Figure, ONLY_SUPER, Text } from '../../components/admin/fields';
import { Badge, Skeleton, useLoad } from '../../components/ridemate/ui';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCoupons, getPromotionReport, setCouponActive } from '../../services/couponService';
import { rupees } from '../../services/ridePaymentService';
import { AUDIENCES, offerDay, offerTitle } from '../../utils/offers';

function stateOf(c) {
  if (!c.is_active) return ['Off', 'grey'];
  if (new Date(c.ends_at) <= new Date()) return ['Ended', 'grey'];
  if (new Date(c.starts_at) > new Date()) return ['Starts later', 'blue'];
  if (c.max_uses && c.used + c.held >= c.max_uses) return ['Used up', 'amber'];
  return ['Running', 'green'];
}

function Report() {
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const { loading, data: r, error, reload } = useLoad(useCallback(() => getPromotionReport(from, to), [from, to]));
  return (
    <section aria-labelledby="promo-report" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="promo-report" className="text-xl font-semibold text-ink">Results</h2><p className="text-sm text-slate-600">Real bookings only. Test payments are left out.</p></div>
        <div className="flex min-w-0 flex-wrap gap-3"><Text label="From" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /><Text label="To" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      {loading ? <Skeleton n={1} className="h-24" /> : error ? <ErrorState message={error} onRetry={reload} /> : (<>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Paid with a coupon" value={r.paid_bookings} note={`${r.waiting} not paid yet, ${r.given_back} cancelled or refunded`} />
          <Figure label="Discount given" value={rupees(r.discount_paise)} note={`${rupees(r.from_budget_paise)} of it from budgets`} />
          <Figure label="Our fees after discount" value={rupees(r.fees_after_paise)} note="From these bookings, before gateway charges and tax" />
          <Figure label="Budget left" value={rupees(r.budget_left_paise)} note={r.budget_paise ? `of ${rupees(r.budget_paise)}` : 'No coupon has a budget'} />
        </div>
        {Object.keys(r.services).length ? <p className="text-sm text-slate-700">{Object.entries(r.services).map(([s, v]) => `${s}: ${v.paid} paid, ${rupees(v.discount_paise)}`).join(' · ')}</p> : null}
      </>)}
    </section>
  );
}

export default function AdminOffersPage() {
  useDocumentTitle('Coupons');
  const { loading, data, error, reload } = useLoad(getCoupons);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  async function toggle(c) {
    setBusy(c.id);
    const { error: failed } = await setCouponActive(c.id, !c.is_active);
    setBusy('');
    if (failed) { toast.error(failed); return; }
    toast.success(c.is_active ? `${c.code} is paused.` : `${c.code} is on.`);
    reload();
  }
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-bold text-ink">Coupons</h1><p className="mt-1 max-w-2xl text-slate-600">A discount is taken from our own fee. Ticket price and driver share are never touched, unless you give a coupon its own budget.</p></div>
        {data?.can_change ? <button type="button" onClick={() => setOpen({})} className="btn-primary"><Plus className="h-4 w-4" aria-hidden="true" />New coupon</button> : null}
      </header>
      {data && !data.can_change ? <p className="text-sm text-slate-600">{ONLY_SUPER}</p> : null}
      <Report />
      <section aria-labelledby="coupon-list" className="space-y-3">
        <h2 id="coupon-list" className="text-xl font-semibold text-ink">All coupons</h2>
        {loading ? <Skeleton n={3} className="h-28" /> : error ? <ErrorState message={error} onRetry={reload} /> : data.coupons.length ? (
          <ul className="space-y-3">{data.coupons.map((c) => {
            const [label, tone] = stateOf(c);
            return (
              <li key={c.id} className="card-surface flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2"><strong className="font-mono text-lg tracking-wider text-ink">{c.code}</strong><Badge tone={tone}>{label}</Badge>{c.is_public ? null : <Badge>Not listed</Badge>}{c.is_automatic ? <Badge tone="blue">Automatic</Badge> : null}</p>
                  <p className="mt-1 font-semibold text-ink">{offerTitle(c)}</p>
                  <p className="text-sm text-slate-600">{c.name} · {c.services.join(', ')} · {AUDIENCES[c.audience]} · {offerDay(c.starts_at)} to {offerDay(c.ends_at)}</p>
                </div>
                <dl className="grid grid-cols-3 gap-4 text-sm lg:w-80">
                  <div><dt className="text-slate-600">Paid</dt><dd className="font-semibold tabular-nums text-ink">{c.used}{c.max_uses ? ` of ${c.max_uses}` : ''}</dd></div>
                  <div><dt className="text-slate-600">Given</dt><dd className="font-semibold tabular-nums text-ink">{rupees(c.given_paise)}</dd></div>
                  <div><dt className="text-slate-600">{c.budget_paise ? 'Budget left' : 'Not paid yet'}</dt><dd className="font-semibold tabular-nums text-ink">{c.budget_paise ? rupees(c.budget_paise - c.given_paise - c.reserved_paise) : c.held}</dd></div>
                </dl>
                {data.can_change ? <div className="flex shrink-0 gap-2"><button type="button" className="btn-secondary min-h-[44px]" onClick={() => setOpen(c)} aria-label={`Edit ${c.code}`}>Edit</button><button type="button" disabled={busy === c.id} onClick={() => toggle(c)} aria-label={`${c.is_active ? 'Pause' : 'Turn on'} ${c.code}`} className={`min-h-[44px] ${c.is_active ? 'btn-secondary' : 'btn-brand'}`}>{c.is_active ? 'Pause' : 'Turn on'}</button></div> : null}
              </li>
            );
          })}</ul>
        ) : <EmptyState icon={BadgePercent} title="No coupons yet" description="Customers see no discount until you make a coupon and turn it on." />}
      </section>
      {open ? <CouponForm coupon={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} /> : null}
    </div>
  );
}
