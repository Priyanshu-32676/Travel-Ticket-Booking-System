import { useEffect, useRef, useState } from 'react';
import { Compass, LocateFixed, Minus, Navigation2, Plus, Route } from 'lucide-react';
import { AttributionControl, LngLatBounds, Map as RoadMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { NO_LINE, PIN, circleOf, lineOf, loadStyle, vehicleSvg } from './mapStyle';
import { ahead, angleGap, between } from '../../../utils/liveTrack';
import { isTwoWheeler } from '../../../utils/rideFormat';

setWorkerUrl(workerUrl); // a file of our own, so that the security rules of the site stay as strict as they are
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const turnTo = (from, to) => ((to - from + 540) % 360) - 180;
const icon = (html, label) => { const el = document.createElement('div'); el.innerHTML = html; el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); return el; };

function Control({ icon: Icon, label, active, style, ...rest }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} className={`live-control ${active ? '!bg-ink !text-white' : ''}`} {...rest}><Icon className="h-5 w-5" style={style} aria-hidden="true" /></button>;
}

// track: the answer of useLiveTrack. places: [{ kind: 'pickup' | 'drop' | 'stop', lat, lon, label }]. room: pixels that other things cover.
// The camera follows the vehicle until the person moves the map. Then it stays where they put it, until they ask to follow again.
export default function LiveMap({ track, places, vehicleType, turning = false, room, onFail, label }) {
  const box = useRef(null), map = useRef(null), car = useRef(null), at = useRef(null), from = useRef(null);
  const held = useRef(false), camera = useRef({}), drawn = useRef(0), frame = useRef(0);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState('overview'); // 'follow' | 'overview' | 'free'
  const [heading, setHeading] = useState(turning); // the map turns with the vehicle
  const [angle, setAngle] = useState(0);
  const [me, setMe] = useState('');
  const fail = useRef(onFail);
  const { view, route, fix, trail, off, state } = track;
  const old = state === 'lost';
  useEffect(() => { fail.current = onFail; camera.current = { mode, heading, room }; });

  useEffect(() => {
    let gone = false, m = null, watch, late;
    loadStyle().then((style) => {
      if (gone) return;
      const first = places.find((p) => p.lat != null);
      m = new RoadMap({ container: box.current, style, center: first ? [first.lon, first.lat] : [80.648, 16.506], zoom: 13, maxZoom: 19, minZoom: 4, maxPitch: 60, attributionControl: false, locale: { 'Map.Title': label }, fadeDuration: calm() ? 0 : 200 });
      map.current = m;
      m.addControl(new AttributionControl({ compact: true, customAttribution: 'Routes by <a href="https://maps.olakrutrim.com/" target="_blank" rel="noreferrer">Ola Maps</a>' }), 'bottom-left');
      const free = (e) => { if (e.originalEvent) setMode('free'); };
      for (const e of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) m.on(e, free);
      const hold = () => { held.current = true; }, release = () => { held.current = false; };
      for (const e of ['mousedown', 'touchstart']) m.on(e, hold);
      for (const e of ['mouseup', 'touchend', 'touchcancel', 'dragend']) m.on(e, release);
      m.on('rotate', () => setAngle(Math.round(m.getBearing())));
      m.on('load', () => {
        const under = m.getStyle().layers.find((l) => l.type === 'symbol')?.id, round = { 'line-cap': 'round', 'line-join': 'round' };
        const wide = (n) => ['interpolate', ['linear'], ['zoom'], 9, n * 0.5, 14, n, 18, n * 2];
        for (const id of ['trail', 'route', 'exact']) m.addSource(id, { type: 'geojson', data: NO_LINE });
        m.addLayer({ id: 'exact', type: 'fill', source: 'exact', paint: { 'fill-color': '#1D4ED8', 'fill-opacity': 0.1 } }, under);
        m.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: round, paint: { 'line-color': '#7C8AA5', 'line-width': wide(5), 'line-opacity': 0.75 } }, under);
        m.addLayer({ id: 'route-edge', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#ffffff', 'line-width': wide(10), 'line-opacity': 0.95 } }, under);
        m.addLayer({ id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#1D4ED8', 'line-width': wide(6.5), 'line-opacity-transition': { duration: 500 } } }, under);
        clearTimeout(late);
        setReady(true);
      });
      // No picture after 15 seconds, or a part of the map that cannot start: the simple map takes over.
      late = setTimeout(() => fail.current?.(), 15000);
      m.on('error', (e) => { if (!m.isStyleLoaded() && /planet|webgl|worker/i.test(`${e.error?.message} ${e.error?.url}`)) fail.current?.(); });
      watch = new ResizeObserver(() => m.resize()); watch.observe(box.current);
    }).catch(() => { if (!gone) fail.current?.(); });
    return () => { gone = true; clearTimeout(late); cancelAnimationFrame(frame.current); watch?.disconnect(); m?.remove(); map.current = null; car.current = null; };
  }, []);  

  // Places where people get in and out.
  const key = JSON.stringify(places);
  useEffect(() => {
    if (!ready) return undefined;
    const set = JSON.parse(key).filter((p) => p.lat != null).map((p) => new Marker({ element: icon(PIN[p.kind], p.label), anchor: p.kind === 'stop' ? 'center' : 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map.current));
    return () => set.forEach((x) => x.remove());
  }, [key, ready]);

  // The vehicle glides from the last real position to the newest one, and waits there. It is never moved on by itself.
  useEffect(() => {
    const m = map.current;
    if (!ready) return undefined;
    if (!view || !fix) { car.current?.remove(); car.current = null; at.current = null; m.getSource('exact').setData(NO_LINE); return undefined; }
    if (!car.current) {
      car.current = new Marker({ element: icon(`<div class="live-car">${vehicleSvg(isTwoWheeler(vehicleType))}</div>`, 'Vehicle'), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([view.at[1], view.at[0]]).addTo(m);
      setMode((now) => (now === 'overview' ? 'follow' : now));
    }
    const start = at.current ?? view, began = performance.now();
    const gap = from.current ? fix.time - from.current : 0, far = Math.hypot(start.at[0] - view.at[0], start.at[1] - view.at[1]) > 0.02;
    const lasts = calm() || far || gap <= 0 ? 0 : Math.min(3500, Math.max(300, gap));
    from.current = fix.time;
    m.getSource('exact').setData(fix.accuracy > 20 ? circleOf(view.at, fix.accuracy) : NO_LINE);
    let before = began;
    const step = (now) => {
      const t = lasts ? Math.min(1, (now - began) / lasts) : 1, on = between(start, view, t, route);
      at.current = { ...view, at: on.at, heading: on.heading, along: start.along != null && view.along != null ? start.along + (view.along - start.along) * t : view.along, snapped: view.snapped && start.snapped };
      car.current?.setLngLat([on.at[1], on.at[0]]).setRotation(on.heading);
      if (route && view.along != null && !view.off && (now - drawn.current > 180 || t === 1)) { drawn.current = now; m.getSource('route').setData(lineOf(ahead(route, at.current.along))); }
      const { mode: how, heading: turns, room: r } = camera.current;
      if (how === 'follow' && !held.current) {
        const goal = turns && view.heading != null ? on.heading : 0, bearing = m.getBearing(), ease = lasts ? 1 - Math.exp(-(now - before) / 350) : 1;
        const high = box.current?.clientHeight ?? 0;
        m.jumpTo({ center: [on.at[1], on.at[0]], bearing: bearing + turnTo(bearing, goal) * ease, padding: { top: r.top + (turns ? Math.max(0, high - r.bottom - r.top) * 0.35 : 0), bottom: r.bottom, left: r.left, right: r.right } });
      }
      before = now;
      const turningStill = camera.current.mode === 'follow' && camera.current.heading && view.heading != null && angleGap(m.getBearing(), on.heading) > 1 && now - began < 2500 && !calm();
      if (t < 1 || turningStill) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [view, ready]);  
  useEffect(() => { const el = car.current?.getElement().firstChild; if (el) { el.classList.toggle('is-old', old); el.classList.toggle('is-moving', !old && !fix?.still); } }, [old, fix, ready]);

  // The road. While the vehicle is on another one, the old road stays visible as the last one that was known, in grey.
  useEffect(() => {
    if (!ready) return;
    const m = map.current;
    m.getSource('route').setData(route ? lineOf(view?.along != null && !view.off ? ahead(route, view.along) : route.line) : NO_LINE);
    m.setPaintProperty('route', 'line-color', off ? '#667085' : '#1D4ED8');
    m.setPaintProperty('route', 'line-opacity', off ? 0.55 : 1);
  }, [route, off, ready]);  
  useEffect(() => { if (ready) map.current.getSource('trail').setData(lineOf(view ? [...trail, view.at] : trail)); }, [trail, ready]);  

  // Overview: everything that matters in the free part of the screen.
  const sides = `${room.top},${room.bottom},${room.left},${room.right}`;
  useEffect(() => {
    if (!ready || mode === 'free') return;
    const m = map.current, pad = { top: room.top + 50, bottom: room.bottom + 40, left: room.left + 40, right: room.right + 60 };
    if (mode === 'follow' && at.current) {
      m.easeTo({ center: [at.current.at[1], at.current.at[0]], zoom: Math.max(m.getZoom(), heading ? 17 : 15.5), pitch: heading ? 50 : 0, duration: calm() ? 0 : 700, essential: false });
      held.current = true; setTimeout(() => { held.current = false; }, 720); // let the camera arrive before it follows again
      return;
    }
    const b = new LngLatBounds();
    for (const p of [...(route?.line ?? []), ...(view ? [view.at] : []), ...places.filter((x) => x.lat != null).map((x) => [x.lat, x.lon])]) b.extend([p[1], p[0]]);
    if (!b.isEmpty()) { const high = m.getContainer().clientHeight; if (pad.top + pad.bottom > high - 80) { pad.top = room.top + 10; pad.bottom = Math.max(20, high - pad.top - 120); } m.fitBounds(b, { padding: pad, maxZoom: 16, bearing: 0, pitch: 0, duration: calm() ? 0 : 700 }); }
  }, [mode, heading, ready, sides, route?.version, key]);  

  // Where the person who looks stands. Only on this phone: it is not sent anywhere.
  const mine = useRef(null);
  function locate() {
    setMe('Finding your position…');
    navigator.geolocation?.getCurrentPosition(({ coords }) => {
      setMe(''); if (!map.current) return;
      mine.current ??= new Marker({ element: icon(PIN.me, 'You are here') }).setLngLat([coords.longitude, coords.latitude]).addTo(map.current);
      mine.current.setLngLat([coords.longitude, coords.latitude]); setMode('free');
      map.current.easeTo({ center: [coords.longitude, coords.latitude], zoom: 16, duration: calm() ? 0 : 700 });
    }, (e) => { setMe(e.code === 1 ? 'Location is blocked. Allow it in your browser settings.' : 'Your position could not be found.'); setTimeout(() => setMe(''), 4000); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  }
  const following = mode === 'follow';
  return (
    <div className="absolute inset-0 overflow-hidden bg-slate-100" aria-busy={!ready} style={{ '--low': `${room.bottom}px`, '--left': `${room.left}px` }}>
      <div ref={box} role="region" aria-label={label} className="h-full w-full" />
      {ready ? null : <div className="skeleton absolute inset-0" role="status" aria-label="Loading the map" />}
      <div className="live-controls" style={{ bottom: room.bottom + 16, right: 12 }}>
        {view && !following ? <button type="button" onClick={() => setMode('follow')} className="live-recenter enter"><Navigation2 className="h-4 w-4" aria-hidden="true" />Recentre</button> : null}
        <div className="flex flex-col gap-2">
          <Control icon={Compass} label={heading ? 'Keep north at the top' : 'Turn the map with the vehicle'} active={heading} style={{ transform: `rotate(${-angle - 45}deg)` }} onClick={() => { const next = !heading; setHeading(next); if (!next) map.current?.easeTo({ bearing: 0, pitch: 0, duration: calm() ? 0 : 400 }); if (view) setMode('follow'); }} />
          <Control icon={Route} label="Show the whole route" active={mode === 'overview'} onClick={() => setMode('overview')} />
          {track.mine ? null : <Control icon={LocateFixed} label="Where am I?" onClick={locate} />}
          <span className="hidden flex-col gap-2 md:flex"><Control icon={Plus} label="Zoom in" onClick={() => { setMode('free'); map.current?.zoomIn(); }} /><Control icon={Minus} label="Zoom out" onClick={() => { setMode('free'); map.current?.zoomOut(); }} /></span>
        </div>
      </div>
      {me ? <p role="status" className="live-note" style={{ bottom: room.bottom + 16 }}>{me}</p> : null}
    </div>
  );
}
