import { Fragment, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { Button, Sheet } from '../ridemate/ui';

// One line above a list: a search field, and the rest of the filters in a sheet.
// fields: [{ name, label, options: [[value, text]] }] or [{ name, label, type: 'date' }]. none: the values without any filter.
export default function ListTools({ label, placeholder, values, none, fields = [], onApply, chips }) {
  const [text, setText] = useState(values.search ?? '');
  const [draft, setDraft] = useState(null);
  const used = fields.filter((f) => (values[f.name] ?? '') !== (none[f.name] ?? '')).length;
  const put = (name, value) => setDraft((d) => ({ ...d, [name]: value }));
  const apply = (next) => { setDraft(null); onApply(next); };
  return (
    <div className="space-y-3">
      <div className="flex gap-2.5">
        <form role="search" className="relative min-w-0 flex-1 sm:max-w-md" onSubmit={(e) => { e.preventDefault(); apply({ ...values, search: text }); }}>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input type="search" enterKeyHint="search" aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} className="field-input mt-0 min-h-[48px] pl-11 pr-11" />
          {text ? <button type="button" aria-label="Clear the search" onClick={() => { setText(''); apply({ ...values, search: '' }); }} className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center text-slate-600"><X className="h-4 w-4" /></button> : null}
        </form>
        {fields.length ? <button type="button" onClick={() => setDraft({ ...values })} className="btn-secondary relative min-h-[48px] shrink-0 px-3.5" aria-label={used ? `Filters, ${used} in use` : 'Filters'}><SlidersHorizontal className="h-5 w-5" aria-hidden="true" /><span className="max-sm:hidden">Filters</span>{used ? <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-action-700 px-1 text-[11px] font-bold text-white">{used}</span> : null}</button> : null}
      </div>
      {chips ? <div role="group" aria-label={chips.label} className="scroll-row">{chips.options.map(([v, t]) => <button key={v} type="button" aria-pressed={chips.value === v} onClick={() => chips.onChange(v)} className="chip">{t}</button>)}</div> : null}
      <Sheet open={Boolean(draft)} title="Filters" onClose={() => setDraft(null)} footer={<><Button variant="secondary" className="flex-1" onClick={() => { setText(''); apply({ ...none }); }}>Clear all</Button><Button className="flex-1" onClick={() => apply({ ...draft, search: text })}>Show results</Button></>}>
        {draft ? (
          <div className="space-y-5">
            {fields.filter((f) => f.type !== 'date').map((f) => (
              <fieldset key={f.name}><legend className="text-sm font-bold text-ink">{f.label}</legend>
                <div className="mt-2 flex flex-wrap gap-2">{f.options.map(([v, t]) => <label key={v} className="pick-chip"><input type="radio" name={f.name} value={v} checked={(draft[f.name] ?? '') === v} onChange={() => put(f.name, v)} className="sr-only" />{t}</label>)}</div>
              </fieldset>
            ))}
            {fields.some((f) => f.type === 'date') ? <div className="grid grid-cols-2 gap-3">{fields.filter((f) => f.type === 'date').map((f) => <label key={f.name} className="min-w-0"><span className="text-sm font-bold text-ink">{f.label}</span><input type="date" value={draft[f.name] ?? ''} min={f.name === 'to' ? draft.from || undefined : undefined} max={f.name === 'from' ? draft.to || undefined : undefined} onChange={(e) => put(f.name, e.target.value)} className="field-input min-w-0" /></label>)}</div> : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

export function Pages({ page, pages, onChange, label }) {
  if (pages < 2) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-2 text-sm">
      <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft className="h-4 w-4" aria-hidden="true" />Previous</button>
      <span>Page {page} of {pages}</span>
      <button type="button" className="btn-secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next<ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
    </nav>
  );
}

// A row of a list that opens with a tap. What matters is on the row, the rest is inside.
export function FoldRow({ icon: Icon, title, text, side, badge, children }) {
  return (
    <details className="group">
      <summary className="v-fold flex min-h-[72px] cursor-pointer list-none items-center gap-3 px-4 py-3.5 transition-colors active:bg-slate-50 [&::-webkit-details-marker]:hidden sm:px-5">
        {Icon ? <span className="v-tile is-sun"><Icon className="h-5 w-5" aria-hidden="true" /></span> : null}
        <span className="min-w-0 flex-1"><span className="block break-words font-bold leading-snug text-ink">{title}</span><span className="mt-0.5 block text-[13px] text-slate-600">{typeof text === 'string' ? text.split(', ').map((part, i, all) => <Fragment key={part}><span className="inline-block">{part}{i < all.length - 1 ? ',' : ''}</span>{' '}</Fragment>) : text}</span>{badge ? <span className="mt-1.5 flex">{badge}</span> : null}</span>
        {side ? <span className="v-fold-side">{side}</span> : null}
        <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="v-fold-in">{children}</div>
    </details>
  );
}
export const Facts = ({ rows }) => <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">{rows.filter(Boolean).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-600">{k}</dt><dd className="break-words font-semibold text-ink">{v}</dd></div>)}</dl>;
