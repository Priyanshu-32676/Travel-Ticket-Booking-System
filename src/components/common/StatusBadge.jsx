import { useState } from 'react';

const VARIANT_CLASSES = {
  neutral: 'border-slate-200 bg-slate-100 text-slate-700',
  info: 'border-sky-200 bg-sky-50 text-sky-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  danger: 'border-red-200 bg-red-50 text-red-800',
};

export default function StatusBadge({ label, variant = 'neutral' }) {
  const [first] = useState(label);
  const styles = VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral;
  // A status that changes while the page is open is pointed out once; a list of statuses stays quiet.
  return (
    <span key={label} className={`badge inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${styles} ${label === first ? '' : 'motion-enter'}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" />
      {label}
    </span>
  );
}
