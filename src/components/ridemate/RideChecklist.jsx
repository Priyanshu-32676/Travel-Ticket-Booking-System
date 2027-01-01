import { Check, Clock, X } from 'lucide-react';
import { Button } from './ui';
import { progress } from '../../utils/rideOnboarding';

const MARK = {
  done: ['bg-emerald-700 text-white', Check, 'Done'], waiting: ['bg-amber-100 text-amber-900', Clock, 'Waiting for us'], problem: ['bg-rose-700 text-white', X, 'Needs your action'],
  todo: ['border-2 border-slate-300 bg-white', null, 'To do'],
};

// What is finished, what we are checking and what the member must do next.
// short: a phone shows the bar and what comes next, the same list stands below on that page.
export default function RideChecklist({ steps, links = true, short = false }) {
  const done = progress(steps);
  const next = steps.find((s) => ['problem', 'todo'].includes(s.state));
  return (
    <div>
      <div className="flex items-center gap-3 text-sm">
        <div role="progressbar" aria-label="Verification progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-valuetext={`${done} of ${steps.length} done`} className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-700 transition-[width] duration-300" style={{ width: `${(100 * done) / steps.length}%` }} /></div>
        <span className="font-semibold text-ink">{Math.round((100 * done) / steps.length)}%</span><span className="text-slate-600">{done} of {steps.length}</span>
      </div>
      {short ? <p className="mt-2.5 text-sm text-slate-700 lg:hidden">{next ? <>Next: <strong className="text-ink">{next.label}</strong></> : 'Everything is done or with our team.'}</p> : null}
      <ol className={`mt-3 divide-y divide-slate-100 ${short ? 'max-lg:hidden' : ''}`}>
        {steps.map((s) => {
          const [tone, Icon, said] = MARK[s.state];
          return (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${tone}`}>{Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}<span className="sr-only">{said}</span></span>
              <span className="min-w-0 flex-1 text-sm"><span className="block font-semibold text-ink">{s.label}</span><span className={s.state === 'problem' ? 'text-rose-700' : 'text-slate-600'}>{s.text}</span></span>
              {links && s.to && s.state !== 'done' ? <Button small variant={s.state === 'waiting' ? 'quiet' : 'secondary'} to={s.to}>{s.action}</Button> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
