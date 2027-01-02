import { Check } from 'lucide-react';

// The way of a booking: done steps are ticked, the line fills up to the current one. current = steps.length means all done.
// slim: on a phone only a bar of parts and the name of the present step.
export default function BookingSteps({ steps, current, label, slim = false }) {
  return (
    <nav aria-label={label}>
      {slim ? <p aria-hidden="true" className="mb-2 flex justify-between text-sm md:hidden"><span className="font-bold text-ink">{steps[Math.min(current, steps.length - 1)]}</span><span className="text-slate-600">{current >= steps.length ? 'Done' : `Step ${current + 1} of ${steps.length}`}</span></p> : null}
      <ol className={`steps ${steps.length > 4 ? '' : 'steps-few'} ${slim ? 'steps-slim' : ''}`}>
        {steps.map((name, i) => {
          const state = i < current ? 'done' : i === current ? 'now' : 'next';
          return (
            <li key={name} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="steps-dot">{state === 'done' ? <Check className="pop h-4 w-4" strokeWidth={3} aria-hidden="true" /> : i + 1}</span>
              <span className="steps-name">{name}{state === 'done' ? <span className="sr-only"> (done)</span> : null}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
