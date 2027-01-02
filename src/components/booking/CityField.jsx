import { useEffect, useId, useRef, useState } from 'react';
import { Building2, Check, MapPin, Plane, Search, TrainFront, X } from 'lucide-react';
import { Sheet } from '../ridemate/ui';
import useMedia, { PHONE } from '../../hooks/useMedia';
import usePlaces from '../../hooks/usePlaces';
import { KINDS, placeText } from '../../utils/placeSearch';

const DOT = { from: 'border-action-700 bg-white', to: 'border-emerald-600 bg-emerald-600' };
const ICON = { train: TrainFront, flight: Plane, bus: Building2 };

function PlaceRow({ place, mode, chosen }) {
  const Icon = ICON[mode];
  return (
    <>
      <Icon className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block truncate">{place.name}</span>{place.detail ? <span className="block truncate text-[13px] font-medium text-slate-600">{place.detail}</span> : null}</span>
      {chosen ? <Check className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" /> : null}
      {place.code ? <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[13px] font-extrabold tracking-wide text-ink">{place.code}</span> : null}
    </>
  );
}
const keyOf = (p) => p.code ?? p.name;
const row = 'flex min-h-[54px] w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-[15px] font-semibold text-ink';

function CitySheet({ title, mode, value, onPick, onClose }) {
  const [text, setText] = useState('');
  const kind = KINDS[mode], typed = text.trim();
  const { list, waiting } = usePlaces(mode, text);
  const shown = typed ? list : kind.popular;
  const own = typed && !list.some((p) => p.name.toLowerCase() === typed.toLowerCase());
  const pick = (p) => { onPick(p); onClose(); };
  return (
    <Sheet open tall title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (typed) pick(!waiting && list.length === 1 ? placeText(list[0]) : typed); }}>
        <label className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-slate-300 px-3.5 focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/15">
          <Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /><span className="sr-only">{title}</span>
          <input autoFocus type="text" maxLength={90} autoComplete="off" autoCorrect="off" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} placeholder={kind.ask} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base font-semibold text-ink placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:ring-0" />
          {text ? <button type="button" aria-label="Clear" onClick={() => setText('')} className="-mr-2 grid h-10 w-10 place-items-center text-slate-500"><X className="h-4 w-4" aria-hidden="true" /></button> : null}
        </label>
      </form>
      <h3 className="mb-1 mt-5 text-xs font-bold text-slate-500" aria-live="polite">{typed ? (waiting && !list.length ? 'Searching…' : kind.found) : kind.title}</h3>
      <ul>
        {shown.map((p) => <li key={keyOf(p)}><button type="button" onClick={() => pick(placeText(p))} className={`${row} hover:bg-slate-50`}><PlaceRow place={p} mode={mode} chosen={placeText(p) === value} /></button></li>)}
        {own ? <li><button type="button" onClick={() => pick(typed)} className={`${row} hover:bg-slate-50`}><MapPin className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">Use “{typed}”</span></button></li> : null}
      </ul>
    </Sheet>
  );
}

// A phone opens a full list for the place, a computer shows the matches under the field. Every place can be typed, the lists only help.
export default function CityField({ id, kind, mode = 'train', label, value, error, onChange }) {
  const phone = useMedia(PHONE);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1); // the suggestion chosen with the arrow keys
  const { list } = usePlaces(mode, value, open && !phone);
  const shown = value.trim() ? list : KINDS[mode].popular;
  const suggesting = open && !phone && shown.length > 0;
  const box = useRef(null);
  useEffect(() => { if (suggesting) box.current?.scrollIntoView?.({ block: 'nearest' }); }, [suggesting]); // the field may stand at the lower edge of the window
  const pick = (p) => { onChange(placeText(p)); setOpen(false); setAt(-1); };
  const keys = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!suggesting) { setOpen(true); return; }
      setAt((n) => (e.key === 'ArrowDown' ? (n + 1) % shown.length : (n <= 0 ? shown.length : n) - 1));
    } else if (e.key === 'Enter' && suggesting && shown[at]) { e.preventDefault(); pick(shown[at]); } else if (e.key === 'Escape' && suggesting) { e.preventDefault(); setOpen(false); setAt(-1); }
  };
  const name = <span className="block text-xs font-semibold text-slate-500">{label}<span aria-hidden="true"> *</span></span>;
  const wrong = error ? <p id={`${id}-error`} className="-mt-1 pb-3 pl-[42px] pr-2 text-sm font-medium text-rose-700" role="alert">{error}</p> : null;
  const dot = <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full border-[3px] ${DOT[kind]}`} />;
  if (phone) return (
    <div>
      <button id={id} type="button" aria-haspopup="dialog" aria-describedby={error ? `${id}-error` : undefined} onClick={() => setOpen(true)} className="flex min-h-[68px] w-full items-center gap-3.5 px-3.5 text-left">{dot}
        <span className="min-w-0 flex-1">{name}<span className={`block truncate text-[19px] leading-tight ${value ? 'font-extrabold tracking-tight text-ink' : 'font-medium text-slate-500'}`}>{value || KINDS[mode].hint}</span></span></button>
      {wrong}
      {open ? <CitySheet title={kind === 'from' ? 'Where from?' : 'Where to?'} mode={mode} value={value} onPick={onChange} onClose={() => setOpen(false)} /> : null}
    </div>
  );
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setAt(-1); } }}>
      <div className="flex min-h-[68px] items-center gap-3.5 px-3.5">{dot}
        <div className="min-w-0 flex-1"><label htmlFor={id}>{name}</label>
          <input id={id} type="text" role="combobox" aria-expanded={suggesting} aria-controls={suggesting ? listId : undefined} aria-autocomplete="list" aria-activedescendant={suggesting && shown[at] ? `${listId}-${at}` : undefined} required maxLength={120} autoComplete="off" value={value} placeholder={KINDS[mode].hint} onKeyDown={keys} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={(e) => { setOpen(true); setAt(-1); onChange(e.target.value); }} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-error` : undefined}
            className="block w-full border-0 bg-transparent p-0 text-[19px] font-extrabold leading-tight tracking-tight text-ink placeholder:font-medium placeholder:text-slate-500 focus:outline-none focus:ring-0" /></div></div>
      {suggesting ? (
        <div ref={box} className="absolute scroll-mb-4 left-2 right-2 top-full z-30 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
          <p className="px-2 pb-1 pt-1.5 text-xs font-bold text-slate-500" aria-hidden="true">{value.trim() ? KINDS[mode].found : KINDS[mode].title}</p>
          <ul id={listId} role="listbox" className="max-h-[300px] overflow-y-auto" aria-label={KINDS[mode].found}>
            {shown.map((p, i) => <li key={keyOf(p)} id={`${listId}-${i}`} role="option" aria-selected={i === at} ref={i === at ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className={`${row} cursor-pointer ${i === at ? 'bg-slate-100' : 'hover:bg-slate-50'}`}><PlaceRow place={p} mode={mode} chosen={placeText(p) === value} /></li>)}
          </ul>
        </div>
      ) : null}
      {wrong}
    </div>
  );
}
