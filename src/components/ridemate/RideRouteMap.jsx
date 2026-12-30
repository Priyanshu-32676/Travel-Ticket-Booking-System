import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Maximize2, Minimize2, RotateCw, Crosshair } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { fetchRoadRoute } from '../../services/geoapifyService';

function createPinIcon(color) {
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

const pickupIcon = createPinIcon('#FF6B2C');
const destinationIcon = createPinIcon('#12B76A');
const stopIcon = createPinIcon('#0B1739');
const vehicleIcon = createPinIcon('#1D4ED8');

function FitRouteBounds({ pickup, destination, stops = [], coordinates, recenterTick, expanded }) {
  const map = useMap();
  const boundsKey = [
    pickup?.latitude,
    pickup?.longitude,
    destination?.latitude,
    destination?.longitude,
    stops.length,
    coordinates?.length || 0,
    recenterTick,
    expanded,
  ].join('|');

  useEffect(() => {
    map.invalidateSize();
    const pts = coordinates?.length
      ? coordinates
      : [
          [pickup.latitude, pickup.longitude],
          ...stops.filter((s) => s?.latitude != null && s?.longitude != null).map((s) => [s.latitude, s.longitude]),
          [destination.latitude, destination.longitude],
        ];
    if (pts.length >= 2) {
      map.fitBounds(pts, { padding: [40, 40] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, boundsKey]);
  return null;
}

export default function RideRouteMap({ pickup, destination, stops = [], onRouteLoaded, onRouteStateChange, vehiclePosition = null }) {
  const [route, setRoute] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [recenterTick, setRecenterTick] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const waypointsKey = [pickup, ...stops, destination]
    .filter((p) => p?.latitude != null && p?.longitude != null)
    .map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
    .join('|');

  useEffect(() => {
    if (!pickup?.latitude || !destination?.latitude) {
      setRoute(null);
      setError('');
      setLoading(false);
      onRouteStateChange?.({
        distanceMeters: null,
        durationSeconds: null,
        routeGeometry: null,
        routeStatus: 'idle',
        routeError: '',
        routeKey: '',
      });
      return;
    }
    const ctrl = new AbortController();
    const activeKey = waypointsKey;
    setRoute(null);
    setError('');
    setLoading(true);
    onRouteStateChange?.({
      distanceMeters: null,
      durationSeconds: null,
      routeGeometry: null,
      routeStatus: 'loading',
      routeError: '',
      routeKey: activeKey,
    });
    const waypoints = [pickup, ...stops.filter((s) => s?.latitude != null && s?.longitude != null), destination];
    fetchRoadRoute(waypoints, { signal: ctrl.signal })
      .then(({ route: r, error: err }) => {
        if (ctrl.signal.aborted) return;
        setLoading(false);
        if (err || !r) {
          const msg = err || 'Route preview unavailable.';
          setError(msg);
          onRouteLoaded?.(null);
          onRouteStateChange?.({
            distanceMeters: null,
            durationSeconds: null,
            routeGeometry: null,
            routeStatus: 'error',
            routeError: msg,
            routeKey: activeKey,
          });
        } else {
          setRoute(r);
          onRouteLoaded?.(r);
          onRouteStateChange?.({
            distanceMeters: r.distanceMeters ?? 0,
            durationSeconds: r.durationSeconds ?? 0,
            routeGeometry: r.coordinates ?? [],
            routeStatus: 'success',
            routeError: '',
            routeKey: activeKey,
          });
        }
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') {
          setLoading(false);
          setError('Route preview unavailable.');
          onRouteLoaded?.(null);
          onRouteStateChange?.({
            distanceMeters: null,
            durationSeconds: null,
            routeGeometry: null,
            routeStatus: 'error',
            routeError: 'Route preview unavailable.',
            routeKey: activeKey,
          });
        }
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waypointsKey, refreshTick]);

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
          <FitRouteBounds pickup={pickup} destination={destination} stops={stops} coordinates={route?.coordinates} recenterTick={recenterTick} expanded={expanded} />
          <Marker position={[pickup.latitude, pickup.longitude]} icon={pickupIcon} />
          {stops.filter((s) => s?.latitude != null && s?.longitude != null).map((s, idx) => (
            <Marker key={`${s.latitude}-${s.longitude}-${idx}`} position={[s.latitude, s.longitude]} icon={stopIcon} />
          ))}
          <Marker position={[destination.latitude, destination.longitude]} icon={destinationIcon} />
          {vehiclePosition ? <Marker position={[vehiclePosition.latitude, vehiclePosition.longitude]} icon={vehicleIcon} title="Vehicle" /> : null}
          {route?.coordinates?.length ? (
            <Polyline positions={route.coordinates} pathOptions={{ color: '#1D4ED8', weight: 5 }} />
          ) : null}
        </MapContainer>

        <div className="absolute right-3 top-3 z-[400] flex gap-2">
          <button
            type="button"
            onClick={() => setRecenterTick((t) => t + 1)}
            className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-ink shadow"
          >
            <Crosshair className="h-3.5 w-3.5" /> Recenter
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-ink shadow"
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
          className="inline-flex items-center gap-1 font-semibold text-ink hover:text-action-700"
        >
          <RotateCw className="h-3.5 w-3.5" /> Recalculate
        </button>
      </div>
    </div>
  );
}
