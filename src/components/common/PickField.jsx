import { useEffect, useRef, useState } from 'react';
import { CalendarDays, UsersRound } from 'lucide-react';
import DayPicker, { dayName } from './DayPicker';
import { Button, Counter, Sheet } from '../ridemate/ui';
import { formatClock } from '../../utils/rideFormat';
import { istIso } from '../../utils/rideOffer';

// A field that is answered on a sheet from below: the name of the question above, the answer in large letters.
export function PickField({ id, label, text, hint, icon: Icon, error, onClick, className = '' }) {
  return (
    <div className={className}>
      <button id={id} type="button" aria-haspopup="dialog" aria-describedby={error ? `${id}-error` : undefined} onClick={onClick} className={`pick-field ${error ? 'is-wrong' : ''}`}>
        {Icon ? <Icon className="h-5 w-5 shrink-0 text-slate-500 max-[419px]:hidden" aria-hidden="true" /> : null}
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-slate-500">{label}</span><span className={`block truncate text-[15px] font-bold ${text ? 'text-ink' : 'text-slate-500'}`}>{text || hint}</span></span>
      </button>
      {error ? <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-rose-700">{error}</p> : null}
    </div>
  );
}

// The day, and the time as well when onTime is given. The sheet closes by itself when the day is all that is asked.
// ask: a number that grows when the sheet should open by itself.
export function DateField({ id, label = 'Date', title = 'When do you travel?', value, onChange, time, onTime, min, max, error, hint = 'Choose a date', onClear, ask = 0, className }) {
  const [open, setOpen] = useState(false);
  const asked = useRef(0);
  useEffect(() => { if (ask > asked.current) { asked.current = ask; setOpen(true); } }, [ask]);
  const text = value ? `${dayName(value)}${onTime && time ? `, ${formatClock(istIso(value, time))}` : ''}` : '';
  return (
    <>
      <PickField id={id} label={label} text={text} hint={hint} icon={CalendarDays} error={error} onClick={() => setOpen(true)} className={className} />
      <Sheet open={open} title={title} onClose={() => setOpen(false)} footer={onTime || (onClear && value) ? <>{onClear && value ? <Button variant="secondary" onClick={() => { onClear(); setOpen(false); }}>Remove</Button> : null}<Button className="flex-1" onClick={() => setOpen(false)}>Done</Button></> : null}>
        <DayPicker value={value} min={min} max={max} onChange={(d) => { onChange(d); if (!onTime) setOpen(false); }} />
        {onTime ? <label className="mt-4 flex items-center justify-between gap-4 border-t border-slate-100 pt-4 text-[15px] font-bold text-ink">Time (IST)<input type="time" value={time} onChange={(e) => onTime(e.target.value)} className="rm-input !w-40 !text-base font-bold" /></label> : null}
      </Sheet>
    </>
  );
}

export function PeopleField({ id, label = 'Passengers', title = 'How many people?', value, onChange, max = 6, children }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickField id={id} label={label} text={`${value} ${value > 1 ? 'passengers' : 'passenger'}`} icon={UsersRound} onClick={() => setOpen(true)} />
      <Sheet open={open} title={title} onClose={() => setOpen(false)} footer={<Button className="flex-1" onClick={() => setOpen(false)}>Done</Button>}><Counter label={label} value={value} max={max} onChange={onChange} />{children}</Sheet>
    </>
  );
}
