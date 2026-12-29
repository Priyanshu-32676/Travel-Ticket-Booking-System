import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import { Maximize2, Minimize2, RotateCw, Crosshair } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { fetchRoadRoute } from '../../services/geoapifyService';

function FitRouteBounds({ pickup, destination, coordinates, recenterTick }) {
  const map = useMap();
  useEffect(() => {
    const pts = coordinates?.length
      ? coordinates
      : [[pickup.latitude, pickup.longitude], [destination.latitude, destination.longitude]];
    if (pts.length >= 2) {
      map.fitBounds(pts, { padding: [36, 36] });
    }
  }, [map, pickup, destination, coordinates, recenterTick]);
  return null;
}

export default function RideRouteMap({ pickup, destination }) {
  const [route, setRoute] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [recenterTick, setRecenterTick] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!pickup?.latitude || !destination?.latitude) return;
    const ctrl = new AbortController();
    setRoute(null);
    setError('');
    setLoading(true);
    fetchRoadRoute([pickup, destination], { signal: ctrl.signal })
      .then(({ route: r, error: err }) => {
        if (ctrl.signal.aborted) return;
        setLoading(false);
        if (err) setError(err);
        else setRoute(r);
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') {
          setLoading(false);
          setError('Route preview unavailable.');
        }
      });
    return () => ctrl.abort();
  }, [pickup, destination, refreshTick]);

  if (!pickup?.latitude || !destination?.latitude) return null;

  const center = [
    (pickup.latitude + destination.latitude) / 2,
    (pickup.longitude + destination.longitude) / 2,
  ];

  return (
    <div className={expanded ? 'fixed inset-0 z-50 flex flex-col bg-white' : 'overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm'}>
      <div className={expanded ? 'relative flex-1' : 'relative h-64 w-full sm:h-72'}>
        <MapContainer center={center} zoom={11} className="h-full w-full">
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <FitRouteBounds pickup={pickup} destination={destination} coordinates={route?.coordinates} recenterTick={recenterTick} />
          <Marker position={[pickup.latitude, pickup.longitude]} />
          <Marker position={[destination.latitude, destination.longitude]} />
          {route?.coordinates?.length ? (
            <Polyline positions={route.coordinates} pathOptions={{ color: '#1D4ED8', weight: 5 }} />
          ) : null}
        </MapContainer>

        <div className="absolute right-3 top-3 z-[400] flex gap-2">
          <button
            type="button"
            onClick={() => setRecenterTick((t) => t + 1)}
            className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#0B1739] shadow"
          >
            <Crosshair className="h-3.5 w-3.5" /> Recenter
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#0B1739] shadow"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {expanded ? 'Close' : 'Expand Map'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-[#F7F9FC] px-4 py-3 text-xs text-[#667085]">
        {loading ? (
          <span>Calculating road route...</span>
        ) : route ? (
          <span>
            <strong className="text-[#101828]">{pickup.displayName}</strong> &rarr; <strong className="text-[#101828]">{destination.displayName}</strong> &bull;{' '}
            Distance: <strong className="text-[#101828]">{(route.distanceMeters / 1000).toFixed(1)} km</strong> &bull;{' '}
            Duration: <strong className="text-[#101828]">{Math.round(route.durationSeconds / 60)} mins</strong>
          </span>
        ) : (
          <span className="text-red-600">{error || 'Route unavailable.'}</span>
        )}
        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          className="inline-flex items-center gap-1 font-semibold text-[#0B1739] hover:text-[#FF6B2C]"
        >
          <RotateCw className="h-3.5 w-3.5" /> Recalculate
        </button>
      </div>
    </div>
  );
}
