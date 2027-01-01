import { Check } from 'lucide-react';

const CLASSES = [['3A', 'AC 3 Tier'], ['2A', 'AC 2 Tier'], ['1A', 'First AC'], ['3E', 'AC 3 Economy'], ['SL', 'Sleeper'], ['CC', 'AC Chair Car'], ['EC', 'Executive Chair'], ['2S', 'Second Sitting']];
const Problem = ({ id, children }) => (children ? <p id={id} className="field-error" role="alert">{children}</p> : null);

export default function TrainFields({ values, errors, onChange }) {
  const from = values.source.trim();
  const text = (field, id, label, hint) => (
    <div>
      <label htmlFor={id} className="field-label">{label} <span aria-hidden="true">*</span></label>
      <input id={id} type="text" required maxLength={120} placeholder={hint} value={values[field]} onChange={(e) => onChange(field, e.target.value)} aria-invalid={errors[field] ? 'true' : undefined} aria-describedby={errors[field] ? `${id}-error` : undefined} className="field-input" />
      <Problem id={`${id}-error`}>{errors[field]}</Problem>
    </div>
  );
  return (
    <div className="space-y-5">
      {text('trainNumberOrName', 'train-number-name', 'Train number or name', 'e.g. 12951 or Mumbai Rajdhani')}
      <fieldset aria-describedby={errors.trainClass ? 'train-class-error' : undefined}>
        <legend className="field-label">Class <span aria-hidden="true">*</span></legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {CLASSES.map(([code, name]) => (
            <label key={code} className="class-pick">
              <input type="radio" name="train-class" value={code} checked={values.trainClass === code} onChange={() => onChange('trainClass', code)} className="absolute inset-0 cursor-pointer opacity-0" />
              <span className="block text-[17px] font-extrabold leading-tight text-ink">{code}</span><span className="block truncate text-xs text-slate-600">{name}</span>
              <Check className="class-pick-mark" strokeWidth={3} aria-hidden="true" />
            </label>
          ))}
        </div>
        <Problem id="train-class-error">{errors.trainClass}</Problem>
      </fieldset>
      <div>
        {text('boardingStation', 'boarding-station', 'Boarding station', 'Station name or code')}
        {from && values.boardingStation.trim() !== from ? <button type="button" onClick={() => onChange('boardingStation', from)} className="rm-chip press mt-2">Board at {from}</button> : null}
      </div>
    </div>
  );
}
