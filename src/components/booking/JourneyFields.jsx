import { useState } from 'react';
import { ArrowDownUp, Bus, History, Plane, TrainFront, X } from 'lucide-react';
import { Counter } from '../ridemate/ui';
import { PLACES, quickDates } from '../../utils/places';

const TYPES = [{ value: 'Train', icon: TrainFront, id: 'train' }, { value: 'Flight', icon: Plane, id: 'flight' }, { value: 'Bus', icon: Bus, id: 'bus' }];
const Problem = ({ id, children }) => (children ? <p id={id} className="field-error" role="alert">{children}</p> : null);

export function TravelType({ value, busOpen, onChange }) {
  return (
    <div role="radiogroup" aria-label="Travel type" className="flex gap-1 rounded-xl bg-slate-100 p-1">
      {TYPES.filter((t) => t.value !== 'Bus' || busOpen).map((t) => (
        <label key={t.value} className="service relative flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold text-slate-600 transition-colors has-[:checked]:bg-white has-[:checked]:text-ink has-[:checked]:shadow-card has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-800">
          <input type="radio" name="travel-type" value={t.value} checked={value === t.value} onChange={() => onChange(t.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          <t.icon className={`h-5 w-5 go-${t.id} ${value === t.value ? 'text-action-700' : ''}`} aria-hidden="true" />{t.value}
        </label>
      ))}
    </div>
  );
}

// From, to, dates and how many people. The words and checks stay in the page.
export default function JourneyFields({ values, errors, today, people, recent, onChange, onSwap, onPeople, onRecent, onClearRecent }) {
  const [back, setBack] = useState(Boolean(values.returnDate));
  const place = (field, id, label, hint) => (
    <div className={`min-w-0 flex-1 py-3 pl-4 pr-16 ${field === 'destination' ? 'sm:pl-10 sm:pr-4' : 'sm:pr-10'}`}>
      <label htmlFor={id} className="text-sm font-medium text-slate-600">{label} <span aria-hidden="true">*</span></label>
      <input id={id} type="text" required maxLength={120} list="places" autoComplete="off" value={values[field]} placeholder={hint} onChange={(e) => onChange(field, e.target.value)} aria-invalid={errors[field] ? 'true' : undefined} aria-describedby={errors[field] ? `${id}-error` : undefined}
        className="block w-full border-0 bg-transparent p-0 font-display text-xl font-semibold text-ink placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:ring-0" />
      <Problem id={`${id}-error`}>{errors[field]}</Problem>
    </div>
  );
  return (
    <div className="space-y-5">
      <datalist id="places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
      <div>
        <div className="route-box relative flex flex-col divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white sm:flex-row sm:divide-x sm:divide-y-0">
          {place('source', 'booking-source', 'From', 'City or station')}
          {place('destination', 'booking-destination', 'To', 'City or station')}
          <button type="button" onClick={onSwap} aria-label="Swap from and to" className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-slate-300 bg-white text-ink shadow-card transition-transform hover:border-ink active:rotate-180 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"><ArrowDownUp className="h-4 w-4 sm:rotate-90" aria-hidden="true" /></button>
        </div>
        {recent.length ? (
          <div className="mt-3 flex items-center gap-2">
            <History className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <ul aria-label="Recent routes" className="rm-scroll flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5">{recent.map((r) => <li key={r.type + r.from + r.to} className="shrink-0"><button type="button" className="chip" onClick={() => onRecent(r)}>{r.from} to {r.to}</button></li>)}</ul>
            <button type="button" onClick={onClearRecent} aria-label="Clear recent routes" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
        ) : null}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="journey-date" className="field-label">Journey date <span aria-hidden="true">*</span></label>
          <input id="journey-date" type="date" min={today} required value={values.journeyDate} onChange={(e) => onChange('journeyDate', e.target.value)} aria-invalid={errors.journeyDate ? 'true' : undefined} aria-describedby={errors.journeyDate ? 'journey-date-error' : undefined} className="field-input min-h-[48px] text-base font-semibold" />
          <Problem id="journey-date-error">{errors.journeyDate}</Problem>
          <div role="group" aria-label="Quick dates" className="rm-scroll mt-2 flex gap-2 overflow-x-auto py-0.5">{quickDates(today).map(([name, d]) => <button key={d} type="button" aria-pressed={values.journeyDate === d} onClick={() => onChange('journeyDate', d)} className="chip">{name}</button>)}</div>
        </div>
        <div>
          {back ? (
            <>
              <label htmlFor="return-date" className="field-label">Return date (optional)</label>
              <div className="flex gap-2"><input id="return-date" type="date" min={values.journeyDate || today} value={values.returnDate} onChange={(e) => onChange('returnDate', e.target.value)} aria-invalid={errors.returnDate ? 'true' : undefined} aria-describedby={errors.returnDate ? 'return-date-error' : undefined} className="field-input min-h-[48px] text-base font-semibold" />
                <button type="button" aria-label="Remove return date" onClick={() => { setBack(false); onChange('returnDate', ''); }} className="btn-secondary px-3"><X className="h-4 w-4" /></button></div>
              <Problem id="return-date-error">{errors.returnDate}</Problem>
            </>
          ) : <><p className="field-label" aria-hidden="true">Return</p><button type="button" onClick={() => setBack(true)} className="btn-secondary min-h-[48px] w-full justify-start border-dashed">Add a return date</button></>}
        </div>
      </div>
      <Counter label="Passengers" text="You enter the names in the next step." value={people} max={Math.max(9, people)} onChange={onPeople} />
    </div>
  );
}
