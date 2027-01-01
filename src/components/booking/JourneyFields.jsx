import { X } from 'lucide-react';
import { DateField, PeopleField } from '../common/PickField';
import { PlacePair } from '../ridemate/ui';
import Photo from '../look/Photo';
import CityField from './CityField';
import { PLACES } from '../../utils/places';

const TYPES = [{ value: 'Train', id: 'train' }, { value: 'Flight', id: 'flight' }, { value: 'Bus', id: 'bus' }];

export function TravelType({ value, busOpen, onChange }) {
  const list = TYPES.filter((t) => t.value !== 'Bus' || busOpen);
  return (
    <div role="radiogroup" aria-label="Travel type" className="rm-segments" style={{ '--n': list.length, '--at': Math.max(0, list.findIndex((t) => t.value === value)) }}>
      {list.map((t) => (
        <label key={t.value} className={`!flex !min-h-[48px] cursor-pointer items-center justify-center gap-2.5 !text-[15px] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink ${value === t.value ? '!font-bold !text-ink' : ''}`}>
          <input type="radio" name="travel-type" value={t.value} checked={value === t.value} onChange={() => onChange(t.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          <Photo type={t.id} eager className="h-auto w-12" />{t.value}
        </label>
      ))}
    </div>
  );
}

// The first step: from, to, when and how many people. Everything else is asked later.
export default function JourneyFields({ values, errors, today, people, recent, onChange, onSwap, onPeople, onRecent, onClearRecent }) {
  return (
    <div className="space-y-3">
      <datalist id="places">{PLACES.map((p) => <option key={p} value={p} />)}</datalist>
      <PlacePair onSwap={onSwap} label="Swap from and to">
        <CityField id="booking-source" kind="from" label="From" hint="City or station" value={values.source} error={errors.source} onChange={(v) => onChange('source', v)} />
        <CityField id="booking-destination" kind="to" label="To" hint="City or station" value={values.destination} error={errors.destination} onChange={(v) => onChange('destination', v)} />
      </PlacePair>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <DateField id="journey-date" label="Journey date" title="When do you travel?" value={values.journeyDate} min={today} error={errors.journeyDate} onChange={(d) => { onChange('journeyDate', d); if (values.returnDate && values.returnDate < d) onChange('returnDate', ''); }} />
        <DateField id="return-date" label="Return (optional)" title="When do you come back?" hint="Add a date" value={values.returnDate} min={values.journeyDate || today} error={errors.returnDate} onChange={(d) => onChange('returnDate', d)} onClear={() => onChange('returnDate', '')} />
        <div className="col-span-2 sm:col-span-1"><PeopleField id="booking-people" value={people} max={Math.max(9, people)} onChange={onPeople}><p className="mt-4 text-sm text-slate-600">You enter the names later.</p></PeopleField></div>
      </div>
      {recent.length ? (
        <div className="flex items-center gap-1 pt-1">
          <ul aria-label="Recent routes" className="rm-scroll flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5">{recent.map((r) => <li key={r.type + r.from + r.to} className="shrink-0"><button type="button" className="rm-chip press" onClick={() => onRecent(r)}>{r.from} to {r.to}</button></li>)}</ul>
          <button type="button" onClick={onClearRecent} aria-label="Clear recent routes" className="top-button shrink-0 text-slate-500"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      ) : null}
    </div>
  );
}
