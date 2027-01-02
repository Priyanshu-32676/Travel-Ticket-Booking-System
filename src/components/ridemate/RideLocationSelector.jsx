import { Suspense, lazy, useContext, useEffect, useState } from 'react';
import { LocateFixed, Map, RotateCw, X } from 'lucide-react';
import RideLocationAutocomplete from './RideLocationAutocomplete';
import RidePlaceSheet from './RidePlaceSheet';
import { SavePlaceButton, useSavedPlaces } from './RideSavedPlaces';
import { locate } from './useHere';
import { AuthContext } from '../../context/AuthContext';
import useMedia, { PHONE } from '../../hooks/useMedia';

// The map library is large: load it only when a map is opened.
const RideMapPicker = lazy(() => import('./RideMapPicker'));
const quick = 'inline-flex min-h-[40px] items-center gap-1 rounded-lg px-1 text-[13px] font-semibold text-ink hover:text-action-700 disabled:opacity-50';
const DOT = { pickup: 'border-action-700 bg-white', destination: 'border-emerald-600 bg-emerald-600', stop: 'border-slate-500 bg-white' };

// On a phone: one line that opens a full-screen search. ask: a number that opens it when it changes, for the next step.
function PhoneField({ value, onChange, placeholder, ariaLabel, kind, bare, ask, places }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (ask) setOpen(true); }, [ask]);
  return (
    <div className="min-w-0">
      <div className={`flex items-center ${bare ? '' : 'v-fieldbox rounded-xl border border-slate-300 bg-white'}`}>
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 px-3.5 text-left">
          <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full border-[3px] ${DOT[kind] ?? DOT.stop}`} />
          <span className="min-w-0 flex-1"><span className="sr-only">{ariaLabel}: </span><span className={`block truncate ${value ? 'font-semibold text-ink' : 'text-slate-500'}`}>{value?.displayName || value?.formattedAddress || placeholder}</span></span>
        </button>
        {value ? <button type="button" aria-label={`Clear ${ariaLabel.toLowerCase()}`} onClick={() => onChange(null)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-500"><X className="h-4 w-4" aria-hidden="true" /></button> : null}
      </div>
      {bare ? null : <SavePlaceButton value={value} places={places} className={quick} />}
      {open ? <RidePlaceSheet title={ariaLabel} kind={kind} value={value} onPick={onChange} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

export default function RideLocationSelector({ value, onChange, placeholder, ariaLabel, kind = 'pickup', bare = false, ask = 0 }) {
  const signedIn = Boolean(useContext(AuthContext)?.user);
  const places = useSavedPlaces(signedIn);
  const phone = useMedia(PHONE);
  const [mapOpen, setMapOpen] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  if (phone) return <PhoneField {...{ value, onChange, placeholder, ariaLabel, kind, bare, ask, places }} />;

  async function handleUseGps() {
    setGpsError('');
    setGpsLoading(true);
    const { location, error } = await locate();
    setGpsLoading(false);
    if (location) onChange(location); else setGpsError(error);
  }
  return (
    <div>
      <RideLocationAutocomplete value={value} onSelect={onChange} onClear={() => onChange(null)} placeholder={placeholder} ariaLabel={ariaLabel} kind={kind} places={places ?? []} />
      <div className="flex flex-wrap items-center gap-x-3">
        <button type="button" onClick={handleUseGps} disabled={gpsLoading} className={quick}><LocateFixed className="h-4 w-4" aria-hidden="true" />{gpsLoading ? 'Locating…' : 'Use current location'}</button>
        <button type="button" onClick={() => setMapOpen(true)} className={quick}><Map className="h-4 w-4" aria-hidden="true" />Choose on map</button>
        <SavePlaceButton value={value} places={places} className={quick} />
      </div>
      {gpsError ? <p role="alert" className="flex flex-wrap items-center gap-x-2 text-sm text-rose-700">{gpsError}<button type="button" onClick={handleUseGps} className={quick}><RotateCw className="h-4 w-4" aria-hidden="true" />Retry Location</button></p> : null}
      {mapOpen ? (
        <Suspense fallback={null}>
          <RideMapPicker initialLocation={value} onCancel={() => setMapOpen(false)} onConfirm={(loc) => { onChange(loc); setMapOpen(false); }} />
        </Suspense>
      ) : null}
    </div>
  );
}
