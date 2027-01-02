import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import EmptyArt from '../art/EmptyArt';
import { AlertTriangle, ArrowLeft, ArrowUpDown, BadgeCheck, Check, CheckCircle2, Info, Loader2, Minus, Plus, RefreshCw, Star, X } from 'lucide-react';

// RideMate building blocks. Colours and sizes live here and in the rm-* classes of index.css, not in the pages.
const cx = (...c) => c.filter(Boolean).join(' ');

const BUTTONS = { primary: 'rm-btn-primary', dark: 'rm-btn-dark', secondary: 'rm-btn-secondary', quiet: 'rm-btn-quiet', danger: 'rm-btn-danger' };
export function Button({ variant = 'primary', small = false, icon: Icon, busy = false, to, href, className, children, ...rest }) {
  const cls = cx('rm-btn', BUTTONS[variant], small && 'rm-btn-small', className);
  const body = <>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}{children}</>;
  if (to) return <Link to={to} className={cls} {...rest}>{body}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{body}</a>;
  return <button type="button" className={cls} {...rest} disabled={rest.disabled || busy}>{body}</button>;
}

export function Card({ title, text, action, className, children, as: Tag = 'section', ...rest }) {
  return (
    <Tag className={cx('rm-card p-4 sm:p-5', className)} {...rest}>
      {title ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div><h2 className="rm-h2">{title}</h2>{text ? <p className="mt-1 text-sm text-slate-600">{text}</p> : null}</div>
          {action}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}

const TONES = {
  amber: 'bg-amber-50 text-amber-900 ring-amber-200', green: 'bg-emerald-50 text-emerald-800 ring-emerald-200', blue: 'bg-blue-50 text-blue-800 ring-blue-200',
  red: 'bg-rose-50 text-rose-800 ring-rose-200', grey: 'bg-slate-100 text-slate-700 ring-slate-200',
};
export function Badge({ tone = 'grey', icon: Icon, className, children }) {
  return <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', TONES[tone], className)}>{Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}{children}</span>;
}

const NOTICE_ICON = { amber: AlertTriangle, red: AlertTriangle, green: CheckCircle2, blue: Info, grey: Info };
export function Notice({ tone = 'grey', title, action, className, children, ...rest }) {
  const Icon = NOTICE_ICON[tone];
  return (
    <div className={cx('v-note flex gap-3 rounded-2xl p-4 text-sm ring-1 ring-inset', TONES[tone], className)} {...rest}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{title ? <p className="font-semibold">{title}</p> : null}{children ? <div className={title ? 'mt-0.5' : ''}>{children}</div> : null}{action ? <div className="mt-3">{action}</div> : null}</div>
    </div>
  );
}

// keep: the title is a fact of the page (a date), so a phone shows it below the header too.
export function PageTitle({ title, text, back, action, className, keep = false }) {
  return (
    <div className={cx('rm-title mb-4 sm:mb-6', className)}>
      {back ? <Link to={back.to} className="-ml-1 mb-2 inline-flex max-md:hidden min-h-[36px] items-center gap-1.5 rounded-lg px-1 text-sm font-semibold text-slate-600 hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{back.label}</Link> : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0"><h1 className={cx('rm-h1', keep && 'rm-title-more is-kept')}>{title}</h1>{text ? <p className="rm-title-more mt-1 max-w-2xl text-sm text-slate-600 sm:text-base">{text}</p> : null}</div>
        {action ? <div className="rm-title-more contents">{action}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ n = 3, className = 'h-28' }) {
  return <div role="status" aria-label="Loading" className="space-y-3">{Array.from({ length: n }, (_, i) => <div key={i} className={cx('skeleton rounded-2xl', className)} />)}</div>;
}
export function Empty({ icon: Icon = Info, art, title, text, action, className }) {
  return (
    <div className={cx('rm-card flex flex-col items-center px-5 py-10 text-center', className)}>
      {art ? <EmptyArt type={art} /> : <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-ink"><Icon className="h-6 w-6" aria-hidden="true" /></span>}
      <p className="mt-4 font-display text-lg font-semibold text-ink">{title}</p>
      {text ? <p className="mt-1 max-w-md text-sm text-slate-600">{text}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div> : null}
    </div>
  );
}
export function Failed({ message, onRetry }) {
  return <Notice tone="red" role="alert" title={message || 'This could not be loaded.'} action={onRetry ? <Button variant="secondary" small icon={RefreshCw} onClick={onRetry}>Try again</Button> : null} />;
}

export function Avatar({ name, className = 'h-11 w-11 text-sm' }) {
  const tone = [...String(name || 'M')].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;
  return <span aria-hidden="true" data-tone={tone} className={cx('v-face grid shrink-0 place-items-center rounded-full bg-ink font-bold text-white', className)}>{String(name || 'M').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>;
}
// Only what the other person agreed to show: first name, rating and finished rides.
export function Person({ person, note, size }) {
  if (!person) return null;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={person.name} className={size} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-1.5 font-semibold text-ink">{person.name || 'Member'}{person.verified ? <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-700"><BadgeCheck className="h-4 w-4" aria-hidden="true" />Verified</span> : null}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-slate-600">
          {person.rating ? <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" /><span className="sr-only">Rating </span>{person.rating} ({person.review_count})</span> : <span>No ratings yet</span>}
          {person.completed_rides != null ? <span>&middot; {person.completed_rides} ride{person.completed_rides === 1 ? '' : 's'}</span> : null}{note ? <span>&middot; {note}</span> : null}
        </p>
      </div>
    </div>
  );
}

export function RouteLine({ from, to, stops = [], fromTime, toTime, fromNote, toNote, className }) {
  const rows = [{ name: from, time: fromTime, note: fromNote, dot: 'border-action-700 bg-white' }, ...stops.map((s) => ({ ...(typeof s === 'string' ? { name: s } : s), dot: 'border-slate-400 bg-white', small: true })), { name: to, time: toTime, note: toNote, dot: 'border-emerald-600 bg-emerald-600' }];
  return (
    <ol className={cx('v-line relative', className)}>
      {rows.map((r, i) => (
        <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
          {i < rows.length - 1 ? <span aria-hidden="true" className="absolute bottom-0 left-[5px] top-4 w-0.5 bg-slate-200" /> : null}
          <span aria-hidden="true" className={cx('relative mt-[5px] h-3 w-3 shrink-0 rounded-full border-[3px]', r.dot)} />
          <div className="min-w-0 flex-1">
            <span className="sr-only">{i === 0 ? 'From ' : i === rows.length - 1 ? 'To ' : 'Stop '}</span>
            <span className={cx('break-words', r.small ? 'text-sm text-slate-600' : 'font-semibold leading-snug text-ink')}>{r.name || 'Not chosen'}</span>
            {r.note ? <span className="block text-sm text-slate-600">{r.note}</span> : null}
          </div>
          {r.time ? <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">{r.time}</span> : null}
        </li>
      ))}
    </ol>
  );
}

// even: the tabs share the width of a phone, so that nothing has to be pushed sideways.
export function Tabs({ items, value, onChange, label, even = false }) {
  const refs = useRef({});
  function onKeyDown(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const ids = items.map((t) => t.id);
    const next = ids[(ids.indexOf(value) + step + ids.length) % ids.length];
    onChange(next);
    refs.current[next]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="rm-scroll -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
      {items.map((t) => (
        <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" aria-selected={value === t.id} tabIndex={value === t.id ? 0 : -1} onClick={() => onChange(t.id)}
          className={cx('-mb-px min-h-[44px] border-b-2 text-sm font-semibold transition-colors', even ? 'px-1 max-sm:flex-1 sm:px-3' : 'shrink-0 px-3', value === t.id ? 'border-action-700 text-ink' : 'border-transparent text-slate-600 hover:text-ink')}>
          {t.label}{t.count ? <span className="ml-1.5 rounded-full bg-action-700 px-1.5 py-0.5 text-xs text-white">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

// Two to four choices of which one is on. The mark slides to the chosen one.
export function Segments({ label, options, value, onChange, className }) {
  const at = Math.max(0, options.findIndex(([v]) => v === value));
  return (
    <div role="group" aria-label={label} className={cx('rm-segments', className)} style={{ '--n': options.length, '--at': at }}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}
// Two place lines in one box, joined by a dotted way, with a button that turns them round.
// plain: without the box, for fields that have a frame of their own.
export function PlacePair({ children, onSwap, plain = false, label = 'Swap locations' }) {
  const [turned, setTurned] = useState(0);
  return (
    <div className={cx('relative pr-14', !plain && 'rm-places rounded-2xl border border-slate-300 bg-white')}>
      <div className={plain ? 'space-y-2' : 'divide-y divide-slate-200'}>{children}</div>
      <button type="button" aria-label={label} onClick={() => { setTurned((n) => n + 180); onSwap(); }} className="press absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 raised place-items-center rounded-full"><ArrowUpDown className="h-4 w-4 transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `rotate(${turned}deg)` }} aria-hidden="true" /></button>
    </div>
  );
}

// Only the arrow on a phone, so that the next step has the room.
export function BackButton({ onClick, disabled }) {
  return <Button variant="secondary" disabled={disabled} onClick={onClick} className="shrink-0 max-sm:!min-h-[48px] max-sm:!w-12 max-sm:!px-0"><ArrowLeft className="h-5 w-5 sm:hidden" aria-hidden="true" /><span className="max-sm:sr-only">Back</span></Button>;
}
export function Steps({ steps, current, onGo }) {
  return (
    <nav aria-label="Steps" className="v-stepper mb-5">
      <div className="lg:hidden">
        <p className="flex justify-between text-sm"><span className="font-semibold text-ink">{steps[current - 1]}</span><span className="text-slate-600">Step {current} of {steps.length}</span></p>
        <div className="mt-2 flex gap-1.5" aria-hidden="true">{steps.map((s, i) => <span key={s} className={cx('h-1.5 flex-1 rounded-full transition-colors', i < current ? 'bg-glow' : 'bg-slate-200')} />)}</div>
      </div>
      <ol className="hidden gap-2 lg:flex">
        {steps.map((s, i) => {
          const done = i + 1 < current; const now = i + 1 === current;
          return (
            <li key={s} className="flex-1">
              <button type="button" disabled={!onGo || !done} aria-current={now ? 'step' : undefined} onClick={() => onGo(i + 1)}
                className={cx('flex w-full items-center gap-2 border-t-[3px] pt-3 text-left text-sm font-semibold', done || now ? 'border-glow text-ink' : 'border-slate-200 text-slate-600')}>
                <span aria-hidden="true" className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs', done ? 'bg-emerald-700 text-white' : now ? 'bg-ink text-white' : 'bg-slate-200 text-slate-700')}>{done ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>{s}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Field({ label, hint, error, children, className }) {
  return <label className={cx('block text-sm font-semibold text-ink', className)}>{label}<span className="mt-1.5 block font-normal">{children}</span>{hint ? <span className="mt-1 block text-sm font-normal text-slate-600">{hint}</span> : null}{error ? <span role="alert" className="mt-1 block text-sm font-normal text-rose-700">{error}</span> : null}</label>;
}

export function Counter({ label, text, value, min = 1, max = 9, onChange, name = label.toLowerCase() }) {
  const btn = 'grid h-11 w-11 place-items-center rounded-full border border-slate-300 bg-white text-ink transition hover:border-ink disabled:opacity-40';
  return (
    <div className="v-counter flex items-center justify-between gap-3">
      <div><p className="text-sm font-semibold text-ink">{label}</p>{text ? <p className="text-sm text-slate-600">{text}</p> : null}</div>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} aria-label={`Decrease ${name}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="h-4 w-4" /></button>
        <output className="w-7 text-center text-lg font-bold tabular-nums text-ink" aria-label={label}>{value}</output>
        <button type="button" className={btn} aria-label={`Increase ${name}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function CheckRow({ checked, onChange, label, text, className }) {
  return (
    <label className={cx('v-check flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors', checked ? 'border-ink bg-slate-50' : 'border-slate-200 hover:border-slate-300', className)}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
      <span><span className="font-semibold text-ink">{label}</span>{text ? <span className="block text-slate-600">{text}</span> : null}</span>
    </label>
  );
}

// Points a person has to tick one by one. Start with [], never with ticked boxes. everyPoint() says when all are ticked.
export const everyPoint = (points, ticked) => points.every((p) => ticked.includes(p.key));
export function CheckList({ points, ticked, onChange, label = 'Please confirm' }) {
  return (
    <fieldset className="space-y-2.5"><legend className="mb-2 text-sm font-semibold text-ink">{label}</legend>
      {points.map((p) => <CheckRow key={p.key} checked={ticked.includes(p.key)} onChange={(on) => onChange(on ? [...ticked, p.key] : ticked.filter((k) => k !== p.key))} label={p.label} text={p.text} />)}
    </fieldset>
  );
}

// A dialog on large screens and a bottom sheet on phones. The browser keeps the focus inside and closes it with Escape.
// On a phone it can also be pulled down by its top. tall: uses the whole height there.
export function Sheet({ open, title, onClose, footer, wide = false, tall = false, children }) {
  const ref = useRef(null);
  const pull = useRef(null);
  const grab = {
    onPointerDown: (e) => { if (e.pointerType !== 'mouse' && !e.target.closest('button')) { pull.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); } },
    onPointerMove: (e) => { if (pull.current != null) { ref.current.style.transition = 'none'; ref.current.style.transform = `translateY(${Math.max(0, e.clientY - pull.current)}px)`; } },
    onPointerUp: (e) => { if (pull.current == null) return; const far = e.clientY - pull.current; pull.current = null; ref.current.style.transition = ''; if (far > 90) onClose(); ref.current && (ref.current.style.transform = ''); },
    onPointerCancel: () => { pull.current = null; if (ref.current) ref.current.style.transform = ''; },
  };
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return undefined;
    const opener = document.activeElement;
    if (el.showModal) { if (!el.open) el.showModal(); } else el.setAttribute('open', '');
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; if (el.close && el.open) el.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); }; // back to where the person was
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }} className={cx('rm-sheet', wide && 'rm-sheet-wide', tall && 'rm-sheet-tall')}>
      <div className="flex h-full max-h-[inherit] flex-col">
        <div className="rm-sheet-top" {...grab}>
          <h2 id={id} className="rm-h2">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer ? <div className="badge-room flex flex-wrap gap-3 border-t border-slate-200 px-5 py-3">{footer}</div> : null}
      </div>
    </dialog>
  );
}

// Asks one question and waits for the answer: `const reason = await ask({ ... })`.
// Resolves with the text (or true when there is nothing to type), or null when the person closes it.
const hosts = []; // the newest one on the page asks
export const ask = (question) => new Promise((resolve) => { const show = hosts.at(-1); if (show) show({ ...question, resolve }); else resolve(null); });
export function AskHost() {
  const [q, setQ] = useState(null);
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState([]);
  useEffect(() => {
    const show = (next) => { setText(next.input?.value ?? ''); setTicked([]); setQ(next); };
    hosts.push(show);
    return () => { hosts.splice(hosts.indexOf(show), 1); };
  }, []);
  if (!q) return null;
  const { input } = q;
  const ready = (!input || input.optional || text.trim().length >= (input.min ?? 1)) && (!q.points || everyPoint(q.points, ticked));
  const done = (value) => { setQ(null); q.resolve(value); };
  return (
    <Sheet open title={q.title} onClose={() => done(null)}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) done(input ? text.trim() : true); }}>
        {q.text ? <p className="text-sm text-slate-700">{q.text}</p> : null}
        {input ? (
          <Field label={input.label} hint={input.hint} className="mt-4">
            {input.long ? <textarea rows={3} maxLength={input.max ?? 300} value={text} onChange={(e) => setText(e.target.value)} className="rm-input" autoFocus />
              : <input type={input.type ?? 'text'} step={input.step} maxLength={input.max ?? 300} value={text} onChange={(e) => setText(e.target.value)} className="rm-input" autoFocus />}
          </Field>
        ) : null}
        {q.points ? <div className="mt-4"><CheckList points={q.points} ticked={ticked} onChange={setTicked} /></div> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => done(null)}>{q.cancel ?? 'Back'}</Button>
          <Button type="submit" variant={q.danger ? 'danger' : 'primary'} disabled={!ready}>{q.confirm ?? 'Confirm'}</Button>
        </div>
      </form>
    </Sheet>
  );
}

// Runs a service call that answers { data, error } and keeps the result, with a way to load again.
export function useLoad(fetcher) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    const { data, error } = await fetcher();
    if (mine === turn.current) setState((s) => ({ loading: false, data: error ? s.data : data, error: error || '' }));
  }, [fetcher]);
  useEffect(() => { reload(); return () => { turn.current += 1; }; }, [reload]);
  return { ...state, reload };
}
