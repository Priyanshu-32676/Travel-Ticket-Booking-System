import { useState } from 'react';

const DAY = 86400000;
const utc = (d) => Date.parse(`${d}T00:00:00Z`);
const name = (t, opts) => new Date(t).toLocaleDateString('en-IN', { timeZone: 'UTC', ...opts });
const top = (n) => { const step = 10 ** Math.floor(Math.log10(n)); return [1, 2, 2.5, 5, 10].map((k) => k * step).find((k) => k >= n); };

// One column for each day, week or month, so that a long period stays readable.
export function buckets(days, from, to) {
  const span = (utc(to) - utc(from)) / DAY + 1;
  const mode = span <= 45 ? 'day' : span <= 200 ? 'week' : 'month';
  const startOf = (t) => (mode === 'day' ? t : mode === 'week' ? utc(from) + Math.floor((t - utc(from)) / (7 * DAY)) * 7 * DAY : Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1));
  const map = new Map();
  for (let t = utc(from); t <= utc(to); t += DAY) if (!map.has(startOf(t))) map.set(startOf(t), { gross: 0, payments: 0 });
  for (const d of days) { const b = map.get(startOf(utc(d.day))); if (b) { b.gross += d.gross; b.payments += d.payments; } }
  return { mode, rows: [...map].map(([t, v]) => ({ ...v, label: mode === 'month' ? name(t, { month: 'short', year: 'numeric' }) : name(t, { day: 'numeric', month: 'short' }), title: mode === 'week' ? `Week from ${name(t, { day: 'numeric', month: 'short' })}` : mode === 'month' ? name(t, { month: 'long', year: 'numeric' }) : name(t, { weekday: 'short', day: 'numeric', month: 'short' }) })) };
}

export default function DayChart({ days, from, to, money }) {
  const [at, setAt] = useState(null);
  const { mode, rows } = buckets(days, from, to);
  const max = Math.max(...rows.map((r) => r.gross));
  if (!max) return <p className="text-sm text-slate-600">No payments in this period.</p>;
  const high = top(max), every = Math.ceil(rows.length / 7), shown = at === null ? null : rows[at];
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm"><strong className="text-ink">Paid by customers, by {mode}</strong>
        <span className="text-slate-700" aria-live="polite">{shown ? <>{shown.title}: <strong className="tabular-nums text-ink">{money(shown.gross)}</strong>, {shown.payments} payment{shown.payments === 1 ? '' : 's'}</> : 'Point at a column or tap it'}</span></figcaption>
      <div className="mt-3 flex gap-2">
        <div className="flex h-56 w-14 xl:h-[19rem] shrink-0 flex-col justify-between text-right text-xs tabular-nums text-slate-600" aria-hidden="true">{[high, high / 2, 0].map((v) => <span key={v} className="-my-2">{money(v)}</span>)}</div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-56 items-end xl:h-[19rem] border-b border-slate-300 [background:linear-gradient(rgb(var(--l-slate-200)),rgb(var(--l-slate-200)))_0_0/100%_1px_no-repeat,linear-gradient(rgb(var(--l-slate-200)),rgb(var(--l-slate-200)))_0_50%/100%_1px_no-repeat]" onPointerLeave={() => setAt(null)}>
            {rows.map((r, i) => (
              <button key={r.title} type="button" tabIndex={r.gross ? 0 : -1} aria-label={`${r.title}: ${money(r.gross)}, ${r.payments} payments`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)} className={`flex h-full min-w-0 flex-1 items-end justify-center px-[1.5px] ${at === i ? 'bg-slate-900/5' : ''}`}>
                <span className={`a-col ${at === i ? 'is-on' : ''}`} style={{ height: `${(100 * r.gross) / high}%`, minHeight: r.gross ? 2 : 0 }} />
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex text-xs text-slate-600" aria-hidden="true">{rows.map((r, i) => <span key={r.title} className="min-w-0 flex-1 whitespace-nowrap text-center">{i % every === 0 ? <span className="inline-block -translate-x-0">{r.label}</span> : null}</span>)}</div>
        </div>
      </div>
      <details className="mt-3 text-sm"><summary className="fold font-semibold text-ink">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-left"><thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="py-1.5 font-semibold">Period</th><th scope="col" className="py-1.5 text-right font-semibold">Payments</th><th scope="col" className="py-1.5 text-right font-semibold">Paid</th></tr></thead>
          <tbody>{rows.filter((r) => r.gross).map((r) => <tr key={r.title} className="border-b border-slate-100 tabular-nums"><td className="py-1.5">{r.title}</td><td className="py-1.5 text-right">{r.payments}</td><td className="py-1.5 text-right">{money(r.gross)}</td></tr>)}</tbody></table></details>
    </figure>
  );
}
