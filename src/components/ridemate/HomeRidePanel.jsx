import { Suspense, lazy, useState } from 'react';
import { MapPin, Search } from 'lucide-react';

const HomeRideForm = lazy(() => import('./HomeRideForm'));
const P = '/customer/ridemate';
const MODES = {
  find: { label: 'Find a ride', to: `${P}/find`, submit: 'Search rides', text: 'See members who are driving your way anyway.' },
  offer: { label: 'Offer a ride', to: `${P}/offer`, submit: 'Continue', text: 'Share your empty seats and the fuel cost. You can repeat the ride on other days.' },
  request: { label: 'Request a ride', to: `${P}/request`, submit: 'Continue', text: 'No ride yet? Tell drivers where and when you want to go.' },
};
const START = 'flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-left text-base text-slate-600 hover:border-ink';

// The ride search on the home page. The form with the place search is fetched at the first tap, so the home page stays light.
export default function HomeRidePanel() {
  const [mode, setMode] = useState('find');
  const [open, setOpen] = useState(false);
  const start = () => setOpen(true);
  const closed = (
    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <button type="button" onClick={start} className={START}><MapPin className="h-5 w-5 shrink-0 text-action-700" aria-hidden="true" />Where from?</button>
      <button type="button" onClick={start} className={START}><MapPin className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />Where to?</button>
      <button type="button" onClick={start} className="btn-primary min-h-[52px]"><Search className="h-5 w-5" aria-hidden="true" />{MODES[mode].submit}</button>
    </div>
  );
  return (
    <div>
      <div role="group" aria-label="What do you want to do?" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-grid">
        {Object.entries(MODES).map(([id, m]) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
            className={`min-h-[44px] rounded-lg px-1 text-[13px] font-semibold transition-colors sm:px-5 sm:text-sm ${mode === id ? 'bg-ink text-white shadow-card' : 'text-slate-700 hover:text-ink'}`}>{m.label}</button>
        ))}
      </div>
      <p className="mb-4 mt-3 text-slate-600">{MODES[mode].text}</p>
      {open ? <Suspense fallback={closed}><HomeRideForm to={MODES[mode].to} submitLabel={MODES[mode].submit} /></Suspense> : closed}
    </div>
  );
}
