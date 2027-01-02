import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({
  id,
  name,
  value,
  onChange,
  onBlur,
  autoComplete,
  required = false,
  minLength,
  placeholder,
  error,
  describedBy,
}) {
  const [visible, setVisible] = useState(false);

  const hintId = `${id}-visibility-hint`;
  const combinedDescribedBy = [describedBy, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={combinedDescribedBy || undefined}
        className={`field-input pr-11 ${error ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-pressed={visible}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-describedby={hintId}
        className="absolute inset-y-0 right-0 flex min-w-[44px] items-center justify-center rounded-r-md text-slate-500 hover:text-slate-700"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      <span id={hintId} className="sr-only">
        Toggles password visibility on screen.
      </span>
    </div>
  );
}
