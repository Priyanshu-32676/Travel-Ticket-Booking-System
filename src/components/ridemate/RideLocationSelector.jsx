import { Suspense, lazy, useContext, useState } from 'react';
import { LocateFixed, Map, RotateCw } from 'lucide-react';
import RideLocationAutocomplete from './RideLocationAutocomplete';
import { SavePlaceButton, useSavedPlaces } from './RideSavedPlaces';
import { AuthContext } from '../../context/AuthContext';
import { reverseGeocodeLocation } from '../../services/locationService';

// The map library is large: load it only when a map is opened.
const RideMapPicker = lazy(() => import('./RideMapPicker'));

function getGpsErrorMessage(code) {
  if (code === 1) return 'Location permission denied. Please allow location access or search manually.';
  if (code === 2) return 'GPS position is currently unavailable. Try again or choose on map.';
  if (code === 3) return 'Location request timed out. Please retry or search manually.';
  return 'Unable to determine current location.';
}

export default function RideLocationSelector({
  value,
  onChange,
  placeholder,
  ariaLabel,
  kind = 'pickup',
}) {
  const signedIn = Boolean(useContext(AuthContext)?.user);
  const places = useSavedPlaces(signedIn);
  const [mapOpen, setMapOpen] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);

  function requestPosition(highAccuracy) {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { location, error } = await reverseGeocodeLocation(pos.coords.latitude, pos.coords.longitude);
        setGpsLoading(false);
        if (error) setGpsError(error);
        else if (location) onChange(location);
      },
      (err) => {
        if (highAccuracy && (err.code === 2 || err.code === 3)) {
          requestPosition(false);
          return;
        }
        setGpsLoading(false);
        setGpsError(getGpsErrorMessage(err.code));
      },
      { enableHighAccuracy: highAccuracy, timeout: highAccuracy ? 8000 : 10000, maximumAge: 60000 }
    );
  }

  function handleUseGps() {
    setGpsError('');
    if (!navigator?.geolocation) {
      setGpsError('GPS is not supported in this browser.');
      return;
    }
    setGpsLoading(true);
    requestPosition(true);
  }

  const quick = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold text-ink hover:text-action-700 disabled:opacity-50';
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
