import { useEffect, useState } from 'react';
import { Circle, MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Crosshair, LocateFixed, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { mapIcon, vehicleIcon } from '../../utils/mapPin';

// The background map. The address of the tile service can be changed without a code change: see docs/RIDEMATE_MAPS.md.
// OpenStreetMap's own servers need no key and are only for light use.
const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_CREDIT = import.meta.env.VITE_MAP_TILE_CREDIT || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const OLA = 'Location services by <a href="https://maps.olakrutrim.com/" target="_blank" rel="noreferrer">Ola Maps</a>';

const at = (p) => [p.latitude, p.longitude];
export const hasPoint = (p) => p?.latitude != null && p?.longitude != null;

function Fit({ points, tick, full }) {
  const map = useMap();
  const key = points.map((p) => p.map((n) => n.toFixed(5)).join()).join('|');
  useEffect(() => {
    map.invalidateSize();
    if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 14));
    else if (points.length) map.fitBounds(points, { padding: [44, 44], maxZoom: 16 });
  }, [map, key, tick, full]);
  return null;
}
function Tap({ onTap }) {
  useMapEvents({ click: (e) => onTap(e.latlng.lat, e.latlng.lng) });
  return null;
}
function KeepMap({ onMap }) {
  const map = useMap();
  useEffect(() => {
    onMap(map);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.invalidateSize({ pan: false })); // hidden and shown again, or a phone that is turned
    watch?.observe(map.getContainer());
    map.on('unload', () => { map._animatingZoom = false; }); // a zoom that still runs when the map goes away must not touch it any more
    return () => watch?.disconnect();
  }, [map]);
  return null;
}
function MapButton({ icon: Icon, label, ...rest }) {
  return <button type="button" aria-label={label} title={label} className="grid h-11 w-11 place-items-center rounded-xl bg-white text-ink shadow-md ring-1 ring-slate-900/10 transition hover:bg-slate-50 disabled:opacity-60" {...rest}><Icon className="h-5 w-5" aria-hidden="true" /></button>;
}

// markers: [{ kind: 'pickup' | 'destination' | 'stop' | 'place', latitude, longitude, label, draggable, onMove }]
// vehicles: [{ id, type, latitude, longitude, label, active, stale, accuracy, onSelect }]
export default function RideMap({ markers = [], line = null, vehicles = [], fit = 'all', className = 'h-72 sm:h-80', label = 'Map', onTap, onLocate, canExpand = true, footer, children }) {
  const [map, setMap] = useState(null);
  const [tick, setTick] = useState(0);
  const [full, setFull] = useState(false);
  const [me, setMe] = useState(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState('');
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!full) return undefined;
    const close = (e) => { if (e.key === 'Escape') setFull(false); };
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', close);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', close); };
  }, [full]);

  function locate() {
    setNote('');
    if (!navigator.geolocation) { setNote('This browser cannot find your position.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocating(false);
      const here = { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy };
      if (onLocate) { onLocate(here); return; }
      setMe(here);
      map?.setView(at(here), 15);
    }, (e) => { setLocating(false); setNote(e.code === 1 ? 'Location is blocked. Allow it in your browser settings to see where you are.' : 'Your position could not be found. Try again in the open.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  }

  const spots = markers.filter(hasPoint);
  const points = line?.length && fit !== 'vehicles' ? line : [...spots, ...vehicles.filter(hasPoint)].map(at);
  return (
    <section aria-label={label} className={full ? 'badge-room fixed inset-0 z-50 flex flex-col bg-white' : 'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card'}>
      <div className={`relative isolate w-full bg-slate-100 ${full ? 'min-h-0 flex-1' : className}`}>
        <MapContainer center={points[0] ?? [16.5062, 80.648]} zoom={12} zoomControl={false} className="h-full w-full">
          <TileLayer url={TILE_URL} attribution={`${TILE_CREDIT} | ${OLA}`} maxZoom={19} eventHandlers={{ tileerror: () => setTilesFailed(true), tileload: () => setTilesFailed(false) }} />
          <KeepMap onMap={setMap} />
          <Fit points={points} tick={tick} full={full} />
          {onTap ? <Tap onTap={onTap} /> : null}
          {line?.length ? <><Polyline positions={line} pathOptions={{ color: '#fff', weight: 9, opacity: 0.9 }} interactive={false} /><Polyline positions={line} pathOptions={{ color: '#1D4ED8', weight: 5 }} interactive={false} /></> : null}
          {spots.map((m, i) => (
            <Marker key={`${m.kind}${i}`} position={at(m)} icon={mapIcon(m.kind)} title={m.label} alt={m.label} draggable={Boolean(m.draggable)} keyboard={Boolean(m.draggable)}
              eventHandlers={m.onMove ? { dragend: (e) => { const p = e.target.getLatLng(); m.onMove(p.lat, p.lng); } } : undefined} />
          ))}
          {vehicles.filter(hasPoint).map((v) => (
            <Marker key={v.id} position={at(v)} icon={vehicleIcon(v.type, v)} title={v.label} alt={v.label} zIndexOffset={v.active ? 1000 : 500} eventHandlers={v.onSelect ? { click: v.onSelect, keypress: (e) => { if (e.originalEvent.key === 'Enter') v.onSelect(); } } : undefined} />
          ))}
          {vehicles.filter((v) => hasPoint(v) && v.accuracy > 20).map((v) => <Circle key={`c${v.id}`} center={at(v)} radius={v.accuracy} pathOptions={{ color: '#1D4ED8', weight: 1, fillOpacity: 0.08 }} interactive={false} />)}
          {me ? <Marker position={at(me)} icon={mapIcon('me')} title="You are here" alt="You are here" /> : null}
        </MapContainer>
        <div className="absolute right-3 top-3 z-[500] flex flex-col gap-2">
          {canExpand ? <MapButton icon={full ? Minimize2 : Maximize2} label={full ? 'Close full screen' : 'Full screen'} onClick={() => setFull((f) => !f)} /> : null}
          <MapButton icon={LocateFixed} label="My position" onClick={locate} disabled={locating} />
          {points.length ? <MapButton icon={Crosshair} label="Recenter" onClick={() => setTick((t) => t + 1)} /> : null}
        </div>
        <div className="absolute left-3 top-3 z-[500] flex flex-col overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-slate-900/10">
          <button type="button" aria-label="Zoom in" onClick={() => map?.zoomIn()} className="grid h-11 w-11 place-items-center text-ink hover:bg-slate-50"><Plus className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" aria-label="Zoom out" onClick={() => map?.zoomOut()} className="grid h-11 w-11 place-items-center border-t border-slate-200 text-ink hover:bg-slate-50"><Minus className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        {locating || note || tilesFailed ? (
          <p role="status" className="absolute inset-x-16 top-3 z-[500] mx-auto w-fit max-w-full rounded-xl bg-white px-3 py-2 text-center text-sm font-medium text-ink shadow-md">{locating ? 'Finding your position…' : note || 'The map picture could not load. Your route still works.'}</p>
        ) : null}
        {children}
      </div>
      {footer}
    </section>
  );
}
