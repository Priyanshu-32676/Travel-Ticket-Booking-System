import { Suspense, lazy, useState } from 'react';
import { Search } from 'lucide-react';

const HomeRideForm = lazy(() => import('./HomeRideForm'));
const P = '/customer/ridemate';
const MODES = {
  find: { label: 'Find a ride', to: `${P}/find`, submit: 'Find a ride', text: 'See members who drive your way anyway, and your share before you book.' },
  offer: { label: 'Offer a ride', to: `${P}/offer`, submit: 'Continue', text: 'Share your empty seats and the fuel cost. Repeat it on other days.' },
  request: { label: 'Request a ride', to: `${P}/request`, submit: 'Continue', text: 'No ride yet? Tell drivers where and when you want to go.' },
};
const ROW = 'flex min-h-[64px] w-full items-center gap-3.5 px-3.5 text-left text-[17px] font-medium text-slate-500';

// The ride search on the home page. The form with the place search is fetched at the first tap, so the home page stays light.
export default function HomeRidePanel() {
  const [mode, setMode] = useState('find');
  const [open, setOpen] = useState(false);
  const ids = Object.keys(MODES);
  const start = () => setOpen(true);
  const closed = (
    <div className="space-y-3">
      <div className="divide-y divide-slate-200 rounded-2xl border border-slate-300 bg-white">
        <button type="button" onClick={start} className={ROW}><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border-[3px] border-action-700 bg-white" />Where from?</button>
        <button type="button" onClick={start} className={ROW}><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full bg-emerald-600" />Where to?</button>
      </div>
      <button type="button" onClick={start} className="btn-primary min-h-[52px] w-full"><Search className="h-5 w-5" aria-hidden="true" />{MODES[mode].submit}</button>
    </div>
  );
  return (
    <div>
      <div role="group" aria-label="What do you want to do?" className="rm-segments" style={{ '--n': ids.length, '--at': ids.indexOf(mode) }}>
        {ids.map((id) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className="!min-h-[44px] !px-1 max-[359px]:!text-[12px]">{MODES[id].label}</button>)}
      </div>
      <p className="mb-3 mt-3 text-sm text-slate-600">{MODES[mode].text}</p>
      {open ? <Suspense fallback={closed}><HomeRideForm to={MODES[mode].to} submitLabel={MODES[mode].submit} /></Suspense> : closed}
    </div>
  );
}
