import { Suspense, lazy, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Search } from 'lucide-react';
import Vehicle from '../art/Vehicles';
import { Sheet } from '../ridemate/ui';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { travelServices } from '../../utils/travelServices';
import useHere from '../ridemate/useHere';

const RidePlaceSheet = lazy(() => import('../ridemate/RidePlaceSheet'));
const SHORT = { bike: 'Bike pooling', car: 'Carpooling', train: 'Train', flight: 'Flight', bus: 'Bus' };
const PROMISE = { bike: 'Ride along with a member, share the fuel', car: 'Take an empty seat, share the cost', train: 'We check seats and send you a price first', flight: 'We compare fares and send you a price first' };

// The services as one row of small pictures. On a phone all five are in reach of the thumb without scrolling.
export function ServiceRow() {
  const { settings } = useAgencySettings();
  return (
    <ul className="service-row" aria-label="Services">
      {travelServices(settings?.busEnabled, settings?.site).map((s) => (
        <li key={s.id} className="min-w-0"><Link to={s.to} state={s.state} className="service-pick">
          <span className="service-art"><Vehicle type={s.id} />{s.soon ? <span aria-hidden="true" className="service-soon">Soon</span> : null}</span>
          <span className="service-name">{SHORT[s.id]}{s.soon ? <span className="sr-only">, coming soon</span> : null}</span>
        </Link></li>
      ))}
    </ul>
  );
}

// One question for the whole product: where to? The second one, with what, comes only after the place is known.
export default function GoSearch() {
  const go = useNavigate();
  const { settings } = useAgencySettings();
  const { here } = useHere();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(null);
  const ways = travelServices(settings?.busEnabled, settings?.site).filter((s) => !s.soon);
  const ride = (s) => s.id === 'bike' || s.id === 'car';
  const pick = (s) => { setTo(null); go(s.to, { state: ride(s) ? { ...s.state, pickup: here, destination: to } : { ...s.state, destination: to.city || to.displayName } }); };
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="go-search"><Search className="h-[22px] w-[22px] shrink-0 text-action-700" strokeWidth={2.4} aria-hidden="true" /><span className="min-w-0 flex-1 truncate">Where are you going?</span></button>
      {open ? <Suspense fallback={null}><RidePlaceSheet title="Where are you going?" kind="destination" gps={false} placeholder="City, station, college or area" onPick={setTo} onClose={() => setOpen(false)} /></Suspense> : null}
      <Sheet open={Boolean(to)} title={`To ${to?.displayName ?? ''}`} onClose={() => setTo(null)}>
        <ul className="-mx-2 space-y-1">{ways.map((s) => (
          <li key={s.id}><button type="button" onClick={() => pick(s)} className="press flex min-h-[72px] w-full items-center gap-4 rounded-2xl px-2 text-left hover:bg-slate-50">
            <span className="service-art !h-14 !w-16"><Vehicle type={s.id} /></span>
            <span className="min-w-0 flex-1"><span className="block text-base font-bold text-ink">{SHORT[s.id]}</span><span className="block text-sm text-slate-600">{PROMISE[s.id] ?? s.text}</span></span>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          </button></li>))}</ul>
      </Sheet>
    </>
  );
}
