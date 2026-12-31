// Small parts for the longer forms of the administration.
export function Box({ title, text, children }) {
  return <fieldset className="card-surface min-w-0 space-y-4 p-5"><legend className="sr-only">{title}</legend><div><h2 className="text-lg font-semibold text-ink">{title}</h2>{text ? <p className="mt-0.5 text-sm text-slate-600">{text}</p> : null}</div>{children}</fieldset>;
}
export function Text({ label, hint, className = '', long, ...input }) {
  const Tag = long ? 'textarea' : 'input';
  return <label className={`block ${className}`}><span className="field-label">{label}</span><Tag className="field-input min-h-[44px]" {...(long ? { rows: 3 } : {})} {...input} />{hint ? <span className="mt-1 block text-xs text-slate-600">{hint}</span> : null}</label>;
}
export function Choice({ label, options, hint, className = '', ...rest }) {
  return <label className={`block ${className}`}><span className="field-label">{label}</span><select className="field-input min-h-[44px]" {...rest}>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>{hint ? <span className="mt-1 block text-xs text-slate-600">{hint}</span> : null}</label>;
}
export function Tick({ label, text, checked, onChange }) {
  return <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B1739]" /><span><span className="font-semibold text-ink">{label}</span>{text ? <span className="block text-slate-600">{text}</span> : null}</span></label>;
}
export function Services({ value, onChange, legend = 'Services' }) {
  return <fieldset><legend className="field-label">{legend}</legend><div className="flex flex-wrap gap-2">{['Train', 'Flight', 'RideMate'].map((s) => { const on = value.includes(s); return <label key={s} className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold ${on ? 'border-ink bg-ink text-white' : 'border-slate-300 bg-white text-ink'}`}><input type="checkbox" className="h-4 w-4 accent-[#FF9A5C]" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])} />{s}</label>; })}</div></fieldset>;
}
export function Figure({ label, value, note }) {
  return <div className="card-surface p-4"><p className="text-sm text-slate-600">{label}</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-ink">{value}</p>{note ? <p className="mt-0.5 text-xs text-slate-600">{note}</p> : null}</div>;
}
export const ONLY_SUPER = 'You can look at this page. Only a Super Admin can change it.';
