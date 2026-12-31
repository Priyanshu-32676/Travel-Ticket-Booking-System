import { useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import RideMap from './RideMap';
import { Button, Sheet } from './ui';
import { reverseGeocodeLocation } from '../../services/geoapifyService';

export default function RideMapPicker({ initialLocation, onConfirm, onCancel }) {
  const [coords, setCoords] = useState({ latitude: initialLocation?.latitude ?? 16.5062, longitude: initialLocation?.longitude ?? 80.648 }); // Vijayawada
  const [resolved, setResolved] = useState(initialLocation || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);

  async function resolve(latitude, longitude) {
    const turn = ++latest.current;
    setCoords({ latitude, longitude });
    setLoading(true);
    setError('');
    setResolved(null); // without this, Confirm would save the previous place while the pin shows a new one
    const { location, error: err } = await reverseGeocodeLocation(latitude, longitude);
    if (turn !== latest.current) return; // the pin has moved again
    setLoading(false);
    if (err) setError(err);
    else setResolved(location);
  }
  function locate() {
    if (!navigator?.geolocation) { setError('This browser cannot find your position.'); return; }
    setLoading(true);
    navigator.geolocation.getCurrentPosition((p) => resolve(p.coords.latitude, p.coords.longitude), () => { setLoading(false); setError('Your position could not be found. Move the pin instead.'); }, { enableHighAccuracy: true, timeout: 8000 });
  }

  return (
    <Sheet open wide title="Choose Location on Map" onClose={onCancel} footer={<><Button variant="secondary" className="flex-1" onClick={onCancel}>Cancel</Button><Button className="flex-1" disabled={!resolved || loading} onClick={() => onConfirm(resolved)}>Confirm Location</Button></>}>
      <RideMap label="Choose a place" className="h-[46dvh] sm:h-[52vh]" canExpand={false} onTap={resolve} onLocate={(p) => resolve(p.latitude, p.longitude)}
        markers={[{ ...coords, kind: 'place', label: 'Chosen place. Drag to move.', draggable: true, onMove: resolve }]} />
      <div className="mt-3 flex items-start justify-between gap-3">
        <div aria-live="polite" className="min-w-0 text-sm">
          {error ? <p role="alert" className="text-rose-700">{error}</p> : loading ? <p className="text-slate-600">Finding the address…</p>
            : resolved ? <p className="font-semibold text-ink">{resolved.formattedAddress}</p> : <p className="text-slate-600">Tap the map or drag the pin.</p>}
        </div>
        <Button variant="secondary" small icon={LocateFixed} onClick={locate}>Locate Me</Button>
      </div>
    </Sheet>
  );
}
