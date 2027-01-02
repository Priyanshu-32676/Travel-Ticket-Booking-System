import { Check, ChevronDown, X } from 'lucide-react';
import { LIMITS_SHORT, NOT_SERVICES, RIGHTS_KEPT, SERVICES } from '../../content/ridemate/limits';
import { Card } from './ui';

const List = ({ items, icon: Icon, tone }) => <ul className="space-y-2 text-sm text-slate-700">{items.map((t) => <li key={t} className="flex gap-2.5"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />{t}</li>)}</ul>;

// The full lists, for the Safety Centre and the front page.
// fold: on the front page the lists open with a tap.
export default function RideLimits({ className, fold = false }) {
  const lists = (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div><h3 className="mb-2 text-sm font-semibold text-ink">We offer</h3><List items={SERVICES} icon={Check} tone="text-emerald-700" /></div>
        <div><h3 className="mb-2 text-sm font-semibold text-ink">We do not offer</h3><List items={NOT_SERVICES} icon={X} tone="text-rose-700" /></div>
      </div>
      <p className="mt-5 border-t border-slate-200 pt-4 text-sm text-slate-700">{RIGHTS_KEPT} <a href="/ridemate/policies" className="rm-link">All policies</a></p>
    </>
  );
  if (fold) return (
    <details id="limits" className={`rm-card group scroll-mt-20 ${className ?? ''}`}>
      <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-6 [&::-webkit-details-marker]:hidden"><span className="min-w-0 flex-1"><span className="block font-bold text-ink">What RideMate does and does not do</span><span className="block text-sm text-slate-600">{LIMITS_SHORT}</span></span><ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
      <div className="px-4 pb-5 sm:px-6">{lists}</div>
    </details>
  );
  return (
    <Card title="What RideMate does and does not do" id="limits" className={`scroll-mt-20 ${className ?? ''}`}>
      {lists}
    </Card>
  );
}
export const RideLimitsNote = ({ className }) => <p className={`text-sm text-slate-600 ${className ?? ''}`}>{LIMITS_SHORT} <a href="/ridemate/policies/terms" target="_blank" rel="noreferrer" className="rm-link">Read more</a></p>;
