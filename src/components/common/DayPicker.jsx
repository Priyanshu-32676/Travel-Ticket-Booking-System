import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { quickDates } from '../../utils/places';
import { getTodayIST } from '../../utils/istDate';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const say = (iso, o) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...o }).format(utc(iso));
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

// "Today", "Tomorrow" or "Sat, 9 Jan".
export function dayName(day, today = getTodayIST()) {
  if (!day) return '';
  const away = Math.round((utc(day) - utc(today)) / 86400000);
  return away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : say(day, { weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
}

// One month with days as large as a fingertip, and the usual days on top. Dates are plain text like 2027-01-09, in Indian time.
export default function DayPicker({ value, onChange, min = getTodayIST(), max, quick = true }) {
  const today = getTodayIST();
  const start = value > min ? value : min;
  const [[year, month], setMonth] = useState([Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1]);
  const first = iso(year, month, 1);
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const empty = (utc(first).getUTCDay() + 6) % 7;
  const move = (n) => { const d = new Date(Date.UTC(year, month + n, 1)); setMonth([d.getUTCFullYear(), d.getUTCMonth()]); };
  const closed = (d) => d < min || Boolean(max && d > max);
  return (
    <div>
      {quick ? <div role="group" aria-label="Usual days" className="rm-scroll -mx-5 mb-4 flex gap-2 overflow-x-auto px-5">{quickDates(today).filter(([, d]) => !closed(d)).map(([name, d]) => <button key={name} type="button" aria-pressed={value === d} onClick={() => onChange(d)} className="rm-chip press shrink-0">{name}</button>)}</div> : null}
      <div className="mb-1 flex items-center justify-between">
        <p className="text-base font-extrabold tracking-tight text-ink" aria-live="polite">{say(first, { month: 'long', year: 'numeric' })}</p>
        <span className="-mr-2 flex"><button type="button" aria-label="Month before" disabled={first <= min} onClick={() => move(-1)} className="top-button disabled:opacity-30"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" aria-label="Next month" disabled={Boolean(max && iso(year, month + 1, 1) > max)} onClick={() => move(1)} className="top-button disabled:opacity-30"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button></span>
      </div>
      <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-500" aria-hidden="true">{WEEK.map((d) => <span key={d} className="py-1.5">{d}</span>)}</div>
      <div key={first} className="day-grid">
        {Array.from({ length: count }, (_, i) => {
          const d = iso(year, month, i + 1);
          return <button key={d} type="button" disabled={closed(d)} aria-pressed={value === d} aria-current={d === today ? 'date' : undefined} aria-label={say(d, { day: 'numeric', month: 'long', year: 'numeric' })} onClick={() => onChange(d)} style={i ? undefined : { gridColumnStart: empty + 1 }} className="day">{i + 1}</button>;
        })}
      </div>
    </div>
  );
}
