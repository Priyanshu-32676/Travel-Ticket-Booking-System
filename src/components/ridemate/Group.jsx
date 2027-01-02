import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';

// A settings list as on a phone: a heading, and rows that open a page or unfold in place.
// tone: the colour of the small picture in front of each row.
export function Group({ title, tone = 'sky', children }) {
  return <section aria-label={title} className={`v-group is-${tone}`}><h2 className="mb-2 px-1 text-sm font-semibold text-slate-600">{title}</h2><div className="rm-card divide-y divide-slate-100 overflow-hidden">{children}</div></section>;
}
const Inside = ({ icon: Icon, label, hint, danger, end: End = ChevronRight }) => (
  <>
    <span className={`v-row-icon ${danger ? 'is-danger' : ''}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 py-2.5"><span className={`block font-semibold ${danger ? 'text-rose-700' : 'text-ink'}`}>{label}</span>{hint ? <span className="block truncate text-sm text-slate-600">{hint}</span> : null}</span>
    <End className="rm-row-end h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
  </>
);
const ROW = 'flex min-h-[56px] w-full cursor-pointer items-center gap-3 px-4 text-left transition-colors hover:bg-slate-50 active:bg-slate-100';
export function Row({ to, onClick, ...rest }) {
  return to ? <Link to={to} className={ROW}><Inside {...rest} /></Link> : <button type="button" onClick={onClick} className={ROW}><Inside {...rest} /></button>;
}
// Opens by itself when the address ends with its id. What is inside is made only when it has been opened once.
export function Fold({ id, children, ...rest }) {
  const { hash } = useLocation(), here = hash === `#${id}`;
  const [open, setOpen] = useState(here);
  const ref = useRef(null);
  useEffect(() => { if (here) { setOpen(true); ref.current?.scrollIntoView?.(); } }, [here]);
  return (
    <details ref={ref} id={id} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rm-fold scroll-mt-20">
      <summary className={ROW}><Inside {...rest} end={ChevronDown} /></summary>
      {open ? <div className="px-4 pb-4 pt-1">{children}</div> : null}
    </details>
  );
}
