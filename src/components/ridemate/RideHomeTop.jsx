import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, ChevronDown, Clock3, GraduationCap, Home, LocateFixed, MapPin, Plus, Search } from 'lucide-react';
import { VehicleCardArtwork } from './RideMateArtwork';
import RidePlaceSheet from './RidePlaceSheet';
import { askToSavePlace, useSavedPlaces } from './RideSavedPlaces';
import RideSavedRoutes from './RideSavedRoutes';
import useHere from './useHere';
import { Segments } from './ui';
import { AuthContext } from '../../context/AuthContext';
import { toLocation } from '../../services/ridePlaceService';
import { getRecentPlaces } from '../../utils/rideSearch';

const P = '/customer/ridemate';
const USUAL = [['Home', Home], ['College', GraduationCap], ['Work', Briefcase]];
const ICON = Object.fromEntries(USUAL.map(([l, i]) => [l.toLowerCase(), i]));

// The top of the home page on a phone: where I am, where I want to go, and with what.
export default function RideHomeTop() {
  const go = useNavigate();
  const user = useContext(AuthContext)?.user;
  const { here, setHere, find, busy, error } = useHere();
  const places = useSavedPlaces(Boolean(user));
  const [recent] = useState(() => getRecentPlaces(user?.id, 'destination').slice(0, 3));
  const [mode, setMode] = useState('find');
  const [vehicle, setVehicle] = useState('any');
  const [sheet, setSheet] = useState('');
  const open = (destination) => go(`${P}/${mode === 'find' ? 'find' : 'offer'}`, { state: { pickup: here, destination, ...(mode === 'find' ? { vehicle } : {}) } });
  const missing = places && places.length < 5 ? USUAL.filter(([l]) => !places.some((p) => p.label.toLowerCase() === l.toLowerCase())).slice(0, places.length ? 1 : 3) : [];
  return (
    <section aria-label="Plan a ride" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <button type="button" onClick={() => setSheet('here')} className="-ml-1 flex min-h-[44px] max-w-full items-center gap-1.5 rounded-lg px-1 text-left text-sm text-slate-700">
          <MapPin className="h-4 w-4 shrink-0 text-action-700" aria-hidden="true" /><span className="sr-only">You start from: </span><span className="truncate font-semibold text-ink">{busy ? 'Finding you…' : here?.displayName ?? 'Set where you start'}</span><ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="sr-only">Change</span>
        </button>
        {!here && !busy ? <button type="button" onClick={find} className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-action-700"><LocateFixed className="h-4 w-4" aria-hidden="true" />Use current location</button> : null}
        {error ? <p role="alert" className="w-full text-sm text-rose-700">{error}</p> : null}
      </div>
      <div className="rm-card p-3">
        <Segments label="What do you want to do?" value={mode} onChange={setMode} options={[['find', 'Find a ride'], ['offer', 'Publish a ride']]} />
        <button type="button" aria-haspopup="dialog" onClick={() => setSheet('to')} className="press mt-3 flex min-h-[56px] w-full items-center gap-3 rounded-xl bg-slate-100 px-4 text-left text-base font-semibold text-ink"><Search className="h-5 w-5 text-action-700" aria-hidden="true" />Where are you going?</button>
        {mode === 'find' ? (
          <div role="group" aria-label="With a car or a bike" className="mt-3 grid grid-cols-2 gap-2">
            {[['cars', 'Carpool', 'sedan'], ['bikes', 'Bike pool', 'motorcycle']].map(([id, label, art]) => (
              <button key={id} type="button" aria-pressed={vehicle === id} onClick={() => setVehicle((v) => (v === id ? 'any' : id))} className={`press flex min-h-[64px] items-center justify-between gap-1 rounded-xl border-2 pl-3 pr-2 text-left text-sm font-semibold leading-tight text-ink ${vehicle === id ? 'border-ink bg-slate-50' : 'border-slate-200'}`}><span className="whitespace-nowrap">{label}</span><VehicleCardArtwork type={art} className="h-9 w-auto shrink-0 max-[350px]:hidden" /></button>
            ))}
          </div>
        ) : <p className="mt-2 px-1 text-sm text-slate-600">For a journey you make anyway. Passengers share the cost, it is no income.</p>}
      </div>
      <div className="flex flex-wrap gap-2 empty:hidden" role="group" aria-label="Saved places">
        {(places ?? []).map((p) => { const Icon = ICON[p.label.toLowerCase()] ?? MapPin; return <button key={p.id} type="button" title={p.name} onClick={() => open(toLocation(p))} className="rm-chip press max-w-full"><Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><span className="truncate">{p.label}</span></button>; })}
        {missing.map(([label]) => <button key={label} type="button" onClick={() => setSheet(label)} className="rm-chip press !border-dashed !text-slate-600"><Plus className="h-4 w-4" aria-hidden="true" />Add {label.toLowerCase()}</button>)}
      </div>
      <RideSavedRoutes signedIn={Boolean(user)} onPick={(r) => go(`${P}/${mode === 'find' ? 'find' : 'offer'}`, { state: { pickup: r.from, destination: r.to, vehicle } })} />
      {recent.length ? <ul aria-label="Recent destinations" className="divide-y divide-slate-100">{recent.map((p) => <li key={`${p.latitude}${p.longitude}`}><button type="button" onClick={() => open(p)} className="flex min-h-[52px] w-full items-center gap-3 text-left"><Clock3 className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{p.displayName}</span><span className="block truncate text-sm text-slate-600">{p.formattedAddress}</span></span></button></li>)}</ul> : null}
      {sheet === 'to' ? <RidePlaceSheet title="Where are you going?" kind="destination" gps={false} onPick={open} onClose={() => setSheet('')} /> : null}
      {sheet === 'here' ? <RidePlaceSheet title="Where do you start?" value={here} onPick={setHere} onClose={() => setSheet('')} /> : null}
      {USUAL.some(([l]) => l === sheet) ? <RidePlaceSheet title={`Add ${sheet.toLowerCase()}`} onPick={(p) => askToSavePlace(p, sheet)} onClose={() => setSheet('')} /> : null}
    </section>
  );
}
