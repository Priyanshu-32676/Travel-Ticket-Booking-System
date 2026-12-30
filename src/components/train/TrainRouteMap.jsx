import { useEffect } from 'react';
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function FitRoute({ stops }) {
  const map = useMap();
  useEffect(() => {
    const points = stops.map(s => [s.lat, s.lng]);
    if (points.length > 1) map.fitBounds(points, { padding: [24, 24] });
    else if (points.length) map.setView(points[0], 10);
  }, [map, stops]);
  return null;
}

export default function TrainRouteMap({ route, live }) {
  const stops = (Array.isArray(route?.stops) ? route.stops : []).filter(
    s => Number.isFinite(s.lat) && Number.isFinite(s.lng) && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180
  );
  const sequence = live?.currentLocation?.sequence;
  const reported = stops.find(s => s.code === live?.currentLocation?.stationCode);
  const geometry = route?.geojson?.geometry;
  const hasGeometry = route?.geojson?.type === 'Feature' && geometry?.type === 'LineString' &&
    Array.isArray(geometry.coordinates) && geometry.coordinates.length > 1 &&
    geometry.coordinates.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
      Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
  if (!stops.length && !hasGeometry) return <p className="text-sm text-slate-600">No map coordinates are available.</p>;
  return (
    <div className="space-y-2">
      <MapContainer center={stops.length ? [stops[0].lat, stops[0].lng] : [22, 79]} zoom={5}
        className="h-80 w-full rounded-lg" scrollWheelZoom={false}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <FitRoute stops={stops} />
        {hasGeometry && <GeoJSON key={route.trainNumber} data={route.geojson} style={{ color: '#1d4ed8', weight: 4 }} />}
        {stops.map(s => <CircleMarker key={s.sequence} center={[s.lat, s.lng]} radius={4}
          pathOptions={{ color: sequence != null && s.sequence < sequence ? '#059669' : '#64748b' }}>
          <Popup>{s.name} ({s.code})</Popup>
        </CircleMarker>)}
        {reported && <CircleMarker center={[reported.lat, reported.lng]} radius={9}
          pathOptions={{ color: '#ea580c', fillOpacity: 0.9 }}>
          <Popup>Last reported station: {reported.name} · {live.status || 'Status unavailable'}</Popup>
        </CircleMarker>}
      </MapContainer>
      <p className="text-xs text-slate-600">
        Green stations have been passed. The orange marker identifies the reported station when available.
        {hasGeometry ? ' The blue line follows the supplied track geometry.' : ' Track geometry is unavailable.'}
        {' '}A station marker is not an exact GPS fix.
      </p>
    </div>
  );
}
