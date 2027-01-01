import { Suspense, lazy, useContext, useState } from 'react';
import { ChevronRight, Clock3, LocateFixed, Map } from 'lucide-react';
import RideLocationAutocomplete from './RideLocationAutocomplete';
import { useSavedPlaces } from './RideSavedPlaces';
import { locate } from './useHere';
import { Notice, Sheet } from './ui';
import { AuthContext } from '../../context/AuthContext';
import { getRecentPlaces } from '../../utils/rideSearch';
import { buzz } from '../../utils/haptics';

const RideMapPicker = lazy(() => import('./RideMapPicker')); // the map library is large: only when a map is opened

const Row = ({ icon: Icon, title, text, ...rest }) => (
  <button type="button" className="flex min-h-[56px] w-full items-center gap-3 rounded-xl px-1 text-left active:bg-slate-100 disabled:opacity-60" {...rest}>
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-ink"><Icon className="h-5 w-5" aria-hidden="true" /></span>
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{title}</span>{text ? <span className="block truncate text-sm text-slate-600">{text}</span> : null}</span>
    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
  </button>
);

// Choosing a place on a phone: the whole screen for the search field, so that the keyboard never covers the results.
export default function RidePlaceSheet({ title, kind = 'pickup', value = null, placeholder, gps = true, onPick, onClose }) {
  const user = useContext(AuthContext)?.user;
  const places = useSavedPlaces(Boolean(user));
  const [recent] = useState(() => getRecentPlaces(user?.id));
  const [map, setMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  const pick = (p) => { buzz(); onPick(p); onClose(); };
  async function here() {
    setError(''); setBusy(true);
    const found = await locate();
    setBusy(false);
    if (found.location) pick(found.location); else setError(found.error);
  }
  return (
    <Sheet open tall title={title} onClose={onClose}>
      <RideLocationAutocomplete inline value={null} onSelect={pick} onText={(t) => setTyping(Boolean(t.trim()))} placeholder={placeholder ?? 'Area, college, station or landmark'} ariaLabel={title} kind={kind} places={places ?? []} />
      {typing ? null : (
        <div className="mt-2">
          {gps ? <Row icon={LocateFixed} title={busy ? 'Finding you…' : 'Use current location'} disabled={busy} onClick={here} /> : null}
          <Row icon={Map} title="Choose on map" onClick={() => setMap(true)} />
          {error ? <Notice tone="amber" role="alert" className="my-2">{error}</Notice> : null}
          {recent.length ? <><h3 className="mb-1 mt-4 px-1 text-sm font-semibold text-slate-600">Recent places</h3>{recent.map((p) => <Row key={`${p.latitude}${p.longitude}`} icon={Clock3} title={p.displayName} text={p.formattedAddress} onClick={() => pick(p)} />)}</> : null}
        </div>
      )}
      {map ? <Suspense fallback={null}><RideMapPicker initialLocation={value} onCancel={() => setMap(false)} onConfirm={(p) => { setMap(false); pick(p); }} /></Suspense> : null}
    </Sheet>
  );
}
