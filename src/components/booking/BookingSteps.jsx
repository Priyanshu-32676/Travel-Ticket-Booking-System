import { Check } from 'lucide-react';

// The way of a booking: done steps are ticked, the line fills up to the current one. current = steps.length means all done.
export default function BookingSteps({ steps, current, label }) {
  return (
    <nav aria-label={label}>
      <ol className={steps.length > 4 ? 'steps' : 'steps steps-few'}>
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
