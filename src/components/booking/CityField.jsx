import { useRef, useState } from 'react';
import { Check, MapPin, Search, X } from 'lucide-react';
import { Sheet } from '../ridemate/ui';
import useMedia, { PHONE } from '../../hooks/useMedia';
import { PLACES } from '../../utils/places';

const POPULAR = ['Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Vijayawada', 'Visakhapatnam', 'Kolkata', 'Pune', 'Goa'];
const DOT = { from: 'border-action-700 bg-white', to: 'border-emerald-600 bg-emerald-600' };
const fits = (text) => { const t = text.trim().toLowerCase(); return [...PLACES.filter((p) => p.toLowerCase().startsWith(t)), ...PLACES.filter((p) => !p.toLowerCase().startsWith(t) && p.toLowerCase().includes(t))].slice(0, 8); };

function CitySheet({ title, value, onPick, onClose }) {
  const [text, setText] = useState('');
  const typed = text.trim(), list = typed ? fits(typed) : POPULAR;
  const own = typed && !list.some((p) => p.toLowerCase() === typed.toLowerCase());
  const pick = (p) => { onPick(p); onClose(); };
  const row = 'flex min-h-[52px] w-full items-center gap-3 rounded-xl px-1 text-left text-[15px] font-semibold text-ink hover:bg-slate-50';
  return (
    <Sheet open tall title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (typed) pick(list.length === 1 ? list[0] : typed); }}>
        <label className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-slate-300 px-3.5 focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/15">
          <Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /><span className="sr-only">{title}</span>
          <input autoFocus type="text" maxLength={120} autoComplete="off" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} placeholder="City, station or airport" className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base font-semibold text-ink placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:ring-0" />
          {text ? <button type="button" aria-label="Clear" onClick={() => setText('')} className="-mr-2 grid h-10 w-10 place-items-center text-slate-500"><X className="h-4 w-4" aria-hidden="true" /></button> : null}
        </label>
      </form>
      <h3 className="mb-1 mt-5 text-xs font-bold text-slate-500">{typed ? 'Places' : 'Popular cities'}</h3>
      <ul>
        {list.map((p) => <li key={p}><button type="button" onClick={() => pick(p)} className={row}><MapPin className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" /><span className="flex-1">{p}</span>{p === value ? <Check className="h-5 w-5 text-emerald-700" aria-hidden="true" /> : null}</button></li>)}
        {own ? <li><button type="button" onClick={() => pick(typed)} className={row}><MapPin className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">Use “{typed}”</span></button></li> : null}
      </ul>
    </Sheet>
  );
}

// A phone opens a full list for the place, a computer has a field to type in. Every place can be typed, the list only helps.
export default function CityField({ id, kind, label, hint, value, error, onChange }) {
  const phone = useMedia(PHONE);
  const [open, setOpen] = useState(false);
  const choosing = useRef(false); // moves through the suggestions with the arrow keys
  // Safari keeps Enter for its list of suggestions, also when nothing was chosen in it, and the form never goes on.
  const keys = (e) => {
    if (e.key === 'Enter' && !choosing.current && e.currentTarget.form?.querySelector('[type=submit]') && e.currentTarget.form.requestSubmit) { e.preventDefault(); e.currentTarget.form.requestSubmit(); }
    choosing.current = e.key.startsWith('Arrow') || (choosing.current && e.key !== 'Enter');
  };
  const name = <span className="block text-xs font-semibold text-slate-500">{label}<span aria-hidden="true"> *</span></span>;
  const wrong = error ? <p id={`${id}-error`} className="-mt-1 pb-3 pl-[42px] pr-2 text-sm font-medium text-rose-700" role="alert">{error}</p> : null;
  const dot = <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full border-[3px] ${DOT[kind]}`} />;
  if (phone) return (
    <div>
      <button id={id} type="button" aria-haspopup="dialog" aria-describedby={error ? `${id}-error` : undefined} onClick={() => setOpen(true)} className="flex min-h-[68px] w-full items-center gap-3.5 px-3.5 text-left">{dot}
        <span className="min-w-0 flex-1">{name}<span className={`block truncate text-[19px] leading-tight ${value ? 'font-extrabold tracking-tight text-ink' : 'font-medium text-slate-500'}`}>{value || hint}</span></span></button>
      {wrong}
      {open ? <CitySheet title={kind === 'from' ? 'Where from?' : 'Where to?'} value={value} onPick={onChange} onClose={() => setOpen(false)} /> : null}
    </div>
  );
  return (
    <div>
      <div className="flex min-h-[68px] items-center gap-3.5 px-3.5">{dot}
        <div className="min-w-0 flex-1"><label htmlFor={id}>{name}</label>
          <input id={id} type="text" required maxLength={120} list="places" autoComplete="off" value={value} placeholder={hint} onKeyDown={keys} onChange={(e) => { choosing.current = false; onChange(e.target.value); }} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-error` : undefined}
            className="block w-full border-0 bg-transparent p-0 text-[19px] font-extrabold leading-tight tracking-tight text-ink placeholder:font-medium placeholder:text-slate-500 focus:outline-none focus:ring-0" /></div></div>
      {wrong}
    </div>
  );
}
