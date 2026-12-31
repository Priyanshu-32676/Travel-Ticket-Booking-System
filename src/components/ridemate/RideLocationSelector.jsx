import { useContext, useState } from 'react';
import { LocateFixed, Map, RotateCw } from 'lucide-react';
import RideLocationAutocomplete from './RideLocationAutocomplete';
import RideMapPicker from './RideMapPicker';
import RideSavedPlaces from './RideSavedPlaces';
import { AuthContext } from '../../context/AuthContext';
import { reverseGeocodeLocation } from '../../services/geoapifyService';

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
  iconColor = '#FF6B2C',
}) {
  const signedIn = Boolean(useContext(AuthContext)?.user);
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

  return (
    <div className="space-y-1.5">
      <RideLocationAutocomplete
        value={value}
        onSelect={onChange}
        onClear={() => onChange(null)}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        iconColor={iconColor}
      />
      <div className="flex flex-wrap items-center gap-3 px-1 text-xs">
        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          className="inline-flex items-center gap-1 font-semibold text-ink hover:text-action-700 disabled:opacity-50"
        >
          <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          {gpsLoading ? 'Locating...' : 'Use current location'}
        </button>
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          className="inline-flex items-center gap-1 font-semibold text-ink hover:text-action-700"
        >
          <Map className="h-3.5 w-3.5" aria-hidden="true" />
          Choose on map
        </button>
        <RideSavedPlaces value={value} onPick={onChange} signedIn={signedIn} />
        {gpsError ? (
          <span className="inline-flex items-center gap-1.5 text-red-600">
            {gpsError}
            <button type="button" onClick={handleUseGps} className="inline-flex items-center gap-0.5 font-semibold underline">
              <RotateCw className="h-3 w-3" /> Retry Location
            </button>
          </span>
        ) : null}
      </div>

      {mapOpen ? (
        <RideMapPicker
          initialLocation={value}
          onCancel={() => setMapOpen(false)}
          onConfirm={(loc) => { onChange(loc); setMapOpen(false); }}
        />
      ) : null}
    </div>
  );
}
