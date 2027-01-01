import { useEffect, useRef, useState } from 'react';
import LiveControls from './LiveControls';
import { GOOGLE_MAP_ID, loadGoogle, makeOverlay, onRefused, shifted } from './googleMaps';
import { isDark } from '../../../utils/theme';
import { PIN, vehicleSvg } from './mapStyle';
import { ahead, between } from '../../../utils/liveTrack';
import { isTwoWheeler } from '../../../utils/rideFormat';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const turnTo = (from, to) => ((to - from + 540) % 360) - 180;
const path = (points) => (points ?? []).map(([lat, lng]) => ({ lat, lng }));
const icon = (html, label) => { const el = document.createElement('div'); el.innerHTML = html; el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); return el; };
// Less of what a traveller does not need. With a map ID the style is set in the Google console instead.
const STYLE = [{ featureType: 'poi.business', stylers: [{ visibility: 'off' }] }, { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] }];

// The live map on Google Maps, with the same rules as LiveMap: the vehicle is shown where the phone says it is, and the camera is left alone once the person moves the map.
// The picture ends above the sheet, so that the logo and the terms of Google are always visible.
export default function GoogleLiveMap({ track, places, vehicleType, turning = false, room, onFail, label }) {
  const box = useRef(null), map = useRef(null), on = useRef({}), car = useRef(null), at = useRef(null), from = useRef(null), mine = useRef(null);
  const camera = useRef({}), own = useRef(false), held = useRef(false), drawn = useRef(0), frame = useRef(0), fail = useRef(onFail);
  const [ready, setReady] = useState(false);
  const [turns, setTurns] = useState(false); // only a vector map can turn
  const [mode, setMode] = useState('overview');
  const [heading, setHeading] = useState(turning);
  const [angle, setAngle] = useState(0);
  const [traffic, setTraffic] = useState(false);
  const [note, setNote] = useState('');
  const { view, route, fix, trail, off, state } = track;
  const old = state === 'lost';
  useEffect(() => { fail.current = onFail; camera.current = { mode, heading: heading && turns }; });
  // What we do to the camera ourselves is not "the person moved the map".
  const ours = (act) => { own.current = true; act(); own.current = false; };

  useEffect(() => {
    let gone = false;
    const forget = onRefused(() => fail.current?.());
    loadGoogle().then((maps) => {
      if (gone) return;
      const first = places.find((p) => p.lat != null);
      const m = new maps.Map(box.current, { center: first ? { lat: first.lat, lng: first.lon } : { lat: 16.506, lng: 80.648 }, zoom: 14, minZoom: 4, maxZoom: 20, disableDefaultUI: true, clickableIcons: false, gestureHandling: 'greedy', keyboardShortcuts: true, isFractionalZoomEnabled: true, backgroundColor: isDark() ? '#121B33' : '#F4F5F8', colorScheme: isDark() ? 'DARK' : 'LIGHT', ...(GOOGLE_MAP_ID ? { mapId: GOOGLE_MAP_ID, renderingType: 'VECTOR' } : { styles: STYLE }) });
      map.current = m;
      const line = (o) => new maps.Polyline({ map: m, clickable: false, ...o });
      on.current = { maps, Overlay: makeOverlay(maps), trail: line({ strokeColor: '#7C8AA5', strokeOpacity: 0.75, strokeWeight: 5, zIndex: 1 }), edge: line({ strokeColor: '#ffffff', strokeWeight: 10, zIndex: 2 }), route: line({ strokeColor: '#1D4ED8', strokeWeight: 6, zIndex: 3 }),
        exact: new maps.Circle({ clickable: false, strokeWeight: 0, fillColor: '#1D4ED8', fillOpacity: 0.1 }), traffic: new maps.TrafficLayer() };
      m.addListener('dragstart', () => setMode('free'));
      m.addListener('zoom_changed', () => { if (!own.current) setMode('free'); });
      m.addListener('heading_changed', () => setAngle(Math.round(m.getHeading() ?? 0)));
      m.addListener('renderingtype_changed', () => setTurns(m.getRenderingType() === 'VECTOR'));
      maps.event.addListenerOnce(m, 'tilesloaded', () => { if (!gone) setReady(true); });
    }).catch(() => { if (!gone) fail.current?.(); });
    return () => { gone = true; forget(); cancelAnimationFrame(frame.current); map.current = null; car.current = null; };
  }, []);

  const key = JSON.stringify(places);
  useEffect(() => {
    if (!ready) return undefined;
    const { Overlay } = on.current;
    const set = JSON.parse(key).filter((p) => p.lat != null).map((p) => new Overlay(icon(PIN[p.kind], p.label), [p.lat, p.lon], map.current, { bottom: p.kind !== 'stop' }));
    return () => set.forEach((x) => x.setMap(null));
  }, [key, ready]);

  // The vehicle glides from the last real position to the newest one, and waits there.
  useEffect(() => {
    if (!ready) return undefined;
    const m = map.current, { Overlay, exact, route: road, edge } = on.current;
    if (!view || !fix) { car.current?.setMap(null); car.current = null; at.current = null; exact.setMap(null); return undefined; }
    if (!car.current) { car.current = new Overlay(icon(`<div class="live-car">${vehicleSvg(isTwoWheeler(vehicleType))}</div>`, 'Vehicle'), view.at, m, { z: 5 }); at.current = view; setMode((now) => (now === 'overview' ? 'follow' : now)); }
    const start = at.current ?? view, began = performance.now(), gap = from.current ? fix.time - from.current : 0, far = Math.hypot(start.at[0] - view.at[0], start.at[1] - view.at[1]) > 0.02;
    const lasts = calm() || far || gap <= 0 ? 0 : Math.min(3500, Math.max(300, gap));
    from.current = fix.time;
    exact.setOptions({ map: fix.accuracy > 20 ? m : null, center: { lat: view.at[0], lng: view.at[1] }, radius: fix.accuracy });
    const step = (now) => {
      const t = lasts ? Math.min(1, (now - began) / lasts) : 1, p = between(start, view, t, route);
      at.current = { ...view, at: p.at, heading: p.heading, along: start.along != null && view.along != null ? start.along + (view.along - start.along) * t : view.along, snapped: view.snapped && start.snapped };
      if (route && view.along != null && !view.off && (now - drawn.current > 250 || t === 1)) { drawn.current = now; const rest = path(ahead(route, at.current.along)); road.setPath(rest); edge.setPath(rest); }
      const { mode: how, heading: spin } = camera.current;
      if (how === 'follow' && !held.current) {
        const bearing = m.getHeading() ?? 0, goal = spin && view.heading != null ? p.heading : 0, next = bearing + turnTo(bearing, goal) * (lasts ? 0.06 : 1);
        ours(() => m.moveCamera({ center: shifted(p.at, spin ? (box.current?.clientHeight ?? 0) * 0.2 : 0, m.getZoom(), spin ? next : 0), ...(spin ? { heading: next } : {}) }));
      }
      car.current?.move(p.at);
      const face = car.current?.el.firstChild; if (face) face.style.transform = `rotate(${p.heading - (m.getHeading() ?? 0)}deg)`;
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [view, ready]);
  useEffect(() => { const el = car.current?.el.firstChild; if (el) { el.classList.toggle('is-old', old); el.classList.toggle('is-moving', !old && !fix?.still); } }, [old, fix, ready]);

  useEffect(() => {
    if (!ready) return;
    const { route: road, edge } = on.current, rest = route ? path(view?.along != null && !view.off ? ahead(route, view.along) : route.line) : [];
    road.setPath(rest); edge.setPath(rest);
    road.setOptions({ strokeColor: off ? '#667085' : '#1D4ED8', strokeOpacity: off ? 0.55 : 1 });
  }, [route, off, ready]);
  useEffect(() => { if (ready) on.current.trail.setPath(path(view ? [...trail, view.at] : trail)); }, [trail, ready]);
  useEffect(() => { if (ready) on.current.traffic.setMap(traffic ? map.current : null); }, [traffic, ready]);

  useEffect(() => {
    if (!ready || mode === 'free') return;
    const m = map.current, { maps } = on.current;
    if (mode === 'follow' && at.current) {
      const spin = heading && turns, zoom = Math.max(m.getZoom(), spin ? 17 : 15.5);
      ours(() => m.moveCamera({ center: shifted(at.current.at, 0, zoom), zoom, ...(turns ? { tilt: spin ? 45 : 0 } : {}) }));
      return;
    }
    const b = new maps.LatLngBounds();
    for (const p of [...(route?.line ?? []), ...(view ? [view.at] : []), ...places.filter((x) => x.lat != null).map((x) => [x.lat, x.lon])]) b.extend({ lat: p[0], lng: p[1] });
    if (b.isEmpty()) return;
    held.current = true; own.current = true;
    if (turns) { m.setHeading(0); m.setTilt(0); }
    m.fitBounds(b, { top: room.top + 40, bottom: 30, left: 30, right: 70 });
    maps.event.addListenerOnce(m, 'idle', () => { held.current = false; own.current = false; });
  }, [mode, heading, turns, ready, room.top, route?.version, key]);

  function locate() {
    setNote('Finding your position…');
    navigator.geolocation?.getCurrentPosition(({ coords }) => {
      setNote(''); if (!map.current) return;
      const here = [coords.latitude, coords.longitude];
      if (mine.current) mine.current.move(here); else mine.current = new on.current.Overlay(icon(PIN.me, 'You are here'), here, map.current);
      setMode('free'); ours(() => { map.current.panTo({ lat: here[0], lng: here[1] }); map.current.setZoom(16); });
    }, (e) => { setNote(e.code === 1 ? 'Location is blocked. Allow it in your browser settings.' : 'Your position could not be found.'); setTimeout(() => setNote(''), 4000); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  }
  return (
    <div className="absolute inset-0 overflow-hidden bg-slate-100" aria-busy={!ready}>
      <div className="absolute right-0 top-0" style={{ left: room.left, bottom: room.bottom }}><div ref={box} role="region" aria-label={label} className="h-full w-full" /></div>
      {ready ? null : <div className="skeleton absolute inset-0" role="status" aria-label="Loading the map" />}
      <LiveControls room={{ ...room, bottom: room.bottom + 20 }} seen={Boolean(view)} mode={mode} heading={heading} angle={angle} traffic={traffic} note={note} onFollow={() => setMode('follow')} onAll={() => setMode('overview')} onMe={track.mine ? null : locate} onTraffic={() => setTraffic((t) => !t)}
        onTurn={turns ? () => { setHeading((h) => !h); ours(() => map.current.moveCamera({ heading: 0, tilt: 0 })); if (view) setMode('follow'); } : null}
        onZoom={(by) => { setMode('free'); map.current?.setZoom(map.current.getZoom() + by); }} />
    </div>
  );
}
