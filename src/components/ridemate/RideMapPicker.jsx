import { useRef, useState } from 'react';
import { MapContainer, Marker, useMapEvents } from 'react-leaflet';
import { LocateFixed, X } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import RideMapTiles from './RideMapTiles';
import { createPinIcon } from '../../utils/mapPin';
import { reverseGeocodeLocation } from '../../services/geoapifyService';

const pin = createPinIcon('#C2410C', 26);

function MapClickHandler({ onPickCoords }) {
  useMapEvents({
    click(e) {
      onPickCoords(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function RideMapPicker({ initialLocation, onConfirm, onCancel }) {
  const defaultLat = initialLocation?.latitude ?? 16.5062; // Vijayawada default
  const defaultLon = initialLocation?.longitude ?? 80.648;
  const [coords, setCoords] = useState([defaultLat, defaultLon]);
  const [resolved, setResolved] = useState(initialLocation || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const latest = useRef(0);

  async function resolveCoords(lat, lon) {
    const turn = ++latest.current;
    setCoords([lat, lon]);
    setLoading(true);
    setError('');
    // Without this, Confirm would save the previous place while the pin shows a new one.
    setResolved(null);
    const { location, error: err } = await reverseGeocodeLocation(lat, lon);
    if (turn !== latest.current) return; // the pin has moved again
    setLoading(false);
    if (err) setError(err);
    else setResolved(location);
  }

  function handleLocateMe() {
    if (!navigator?.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolveCoords(pos.coords.latitude, pos.coords.longitude),
      () => { setLoading(false); setError('Unable to access your current GPS location.'); },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="badge-room flex h-full w-full flex-col overflow-hidden bg-white sm:h-[85vh] sm:max-w-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <h2 className="text-base font-bold text-[#101828]">Choose Location on Map</h2>
          <button type="button" onClick={onCancel} aria-label="Close map" className="rounded-lg p-1 text-[#667085] hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex-1">
          <MapContainer center={coords} zoom={13} className="h-full w-full">
            <RideMapTiles />
            <MapClickHandler onPickCoords={resolveCoords} />
            <Marker
              position={coords}
              icon={pin}
              title="Chosen place"
              draggable
              eventHandlers={{
                dragend(e) {
                  const p = e.target.getLatLng();
                  resolveCoords(p.lat, p.lng);
                },
              }}
            />
          </MapContainer>
          <button
            type="button"
            onClick={handleLocateMe}
            className="absolute right-3 top-3 z-[400] inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-ink shadow-md hover:bg-slate-50"
          >
            <LocateFixed className="h-4 w-4 text-action-700" /> Locate Me
          </button>
        </div>

        <div className="border-t bg-white p-4">
          <div className="text-xs text-[#667085]">
            {loading ? 'Resolving address...' : resolved ? (
              <strong className="text-[#101828]">{resolved.formattedAddress}</strong>
            ) : 'Click on the map or drag the marker to select a location.'}
          </div>
          {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
          <div className="mt-3 flex gap-3">
            <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-[#101828]">
              Cancel
            </button>
            <button
              type="button"
              disabled={!resolved || loading}
              onClick={() => onConfirm(resolved)}
              className="flex-1 rounded-xl bg-action-700 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              Confirm Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
