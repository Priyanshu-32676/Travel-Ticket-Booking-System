import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import GoogleLiveMap from '../components/ridemate/live/GoogleLiveMap';
import { shifted } from '../components/ridemate/live/googleMaps';
import { prepareRoute } from '../utils/liveTrack';

// A stand-in for the library of Google that only writes down what it is asked to do. The real one was looked at in a browser, see docs/RIDEMATE_MAPS.md.
const made = { lines: [], overlays: new Set(), maps: [], camera: [] };
function fakeGoogle() {
  const on = {};
  class Thing { constructor(o = {}) { this.o = o; } setOptions(o) { Object.assign(this.o, o); } setPath(p) { this.path = p; } setMap(m) { this.map = m; } }
  return { maps: {
    Map: class { constructor(el, o) { this.o = o; this.zoom = o.zoom; made.maps.push(this); this.on = on; } addListener(e, f) { on[e] = f; } getZoom() { return this.zoom; } getHeading() { return 0; } setZoom(z) { this.zoom = z; } moveCamera(c) { made.camera.push(c); } fitBounds() { made.fitted = true; } },
    Polyline: class extends Thing { constructor(o) { super(o); made.lines.push(this); } }, Circle: Thing, TrafficLayer: class extends Thing { constructor() { super(); made.traffic = this; } },
    OverlayView: class { setMap(m) { if (m) made.overlays.add(this); else made.overlays.delete(this); } getProjection() { return null; } },
    LatLng: class {}, LatLngBounds: class { extend() { this.any = true; } isEmpty() { return !this.any; } },
    event: { addListenerOnce: (m, e, f) => { if (e === 'tilesloaded') f(); } },
  } };
}
const LINE = [[16.50, 80.60], [16.51, 80.61], [16.52, 80.62]];
const route = prepareRoute ? prepareRoute({ line: LINE, version: 1, seconds: 600, meters: 3000 }) : { line: LINE, version: 1 };
const places = [{ kind: 'drop', lat: 16.52, lon: 80.62, label: 'Drop: Vijayawada' }];
const track = (over = {}) => ({ view: { at: [16.505, 80.6049], heading: 45, along: null, off: true }, route, fix: { lat: 16.505, lon: 80.6049, accuracy: 40, time: 1000 }, trail: [[16.50, 80.60]], off: true, state: 'live', ...over });
const show = (t, onFail = vi.fn()) => ({ onFail, ...render(<GoogleLiveMap track={t} places={places} vehicleType="car" room={{ top: 64, bottom: 220, left: 0, right: 0 }} onFail={onFail} label="Live map" />) });
const script = () => document.head.querySelector('script[src*="maps.googleapis.com"]');

beforeEach(() => { Object.assign(made, { lines: [], overlays: new Set(), maps: [], camera: [], fitted: false }); vi.spyOn(performance, 'now').mockReturnValue(0); });
afterEach(() => { vi.restoreAllMocks(); });

it('tells the page to use the other map when the library cannot be loaded, and asks Google only for the map', async () => {
  const { onFail } = show(track());
  expect(script().src).toMatch(/region=IN/);
  expect(script().src).not.toMatch(/libraries=|directions|routes/);
  await act(async () => { script().onerror(); });
  expect(onFail).toHaveBeenCalled();
  script().remove();
});

it('shows the vehicle where the phone is, the road in grey while it is on another one, and leaves the camera to the person who moved the map', async () => {
  const { onFail, rerender } = show(track());
  window.google = fakeGoogle();
  await act(async () => { window.ridemateGoogleReady(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  const car = [...made.overlays].find((o) => o.el.getAttribute('aria-label') === 'Vehicle');
  expect(car.at).toEqual([16.505, 80.6049]); // beside the road, not pulled onto it
  expect(made.lines.find((l) => l.o.zIndex === 3).o.strokeColor).toBe('#667085');
  expect(made.lines.find((l) => l.o.zIndex === 1).path.at(-1)).toEqual({ lat: 16.505, lng: 80.6049 });
  expect([...made.overlays].some((o) => o.el.getAttribute('aria-label') === 'Drop: Vijayawada')).toBe(true);
  expect(made.camera.length).toBeGreaterThan(0);

  act(() => made.maps[0].on.dragstart());
  const moves = made.camera.length;
  rerender(<GoogleLiveMap track={track({ view: { at: [16.506, 80.606], heading: 45, along: null, off: true }, fix: { lat: 16.506, lon: 80.606, accuracy: 10, time: 5000 } })} places={places} vehicleType="car" room={{ top: 64, bottom: 220, left: 0, right: 0 }} onFail={onFail} label="Live map" />);
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  expect(made.camera.length).toBe(moves);
  fireEvent.click(screen.getByRole('button', { name: 'Recentre' }));
  expect(made.camera.length).toBeGreaterThan(moves);
  fireEvent.click(screen.getByRole('button', { name: 'Show traffic' }));
  expect(made.traffic.map).toBe(made.maps[0]);
  expect(screen.queryByRole('button', { name: 'Turn the map with the vehicle' })).toBeNull(); // this map cannot turn

  act(() => window.gm_authFailure()); // the key is taken back, or the daily limit of the owner is reached
  expect(onFail).toHaveBeenCalled();
});

it('puts the vehicle in the lower part of the picture, also on a turned map', () => {
  const north = shifted([16.5, 80.6], 100, 17, 0), east = shifted([16.5, 80.6], 100, 17, 90);
  expect(north.lat).toBeGreaterThan(16.5); expect(north.lng).toBeCloseTo(80.6, 6);
  expect(east.lng).toBeGreaterThan(80.6); expect(east.lat).toBeCloseTo(16.5, 6);
});
