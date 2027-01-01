import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { channel, supabase } = vi.hoisted(() => {
  const channel = { on: vi.fn(() => channel), subscribe: vi.fn((f) => { channel.say = f; return channel; }) };
  return { channel, supabase: { channel: vi.fn(() => channel), removeChannel: vi.fn(), realtime: { sendHeartbeat: vi.fn(), pendingHeartbeatRef: null }, rpc: vi.fn(async () => ({ data: {}, error: null })) } };
});
vi.mock('../lib/supabase', () => ({ supabase }));
import useRideSharing from '../components/ridemate/useRideSharing';
import { LAST_ACTIVITY_STORAGE_KEY } from '../utils/sessionActivity';
import { stopSharing } from '../services/liveSharing';
import { subscribeToRideBooking } from '../services/rideBookingService';

const sent = () => supabase.rpc.mock.calls.filter(([name]) => name === 'share_ride_position').length;
const here = { coords: { latitude: 16.5, longitude: 80.6, accuracy: 10 } };
let geo;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  supabase.rpc.mockImplementation(async () => ({ data: {}, error: null }));
  // Like a phone that lies still: one reading for every new question, then silence.
  geo = { watchPosition: vi.fn((ok) => { ok(here); return geo.watchPosition.mock.calls.length; }), clearWatch: vi.fn() };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
});
afterEach(() => { cleanup(); stopSharing(); vi.useRealTimers(); delete navigator.geolocation; });

it('asks a phone that stands still again, so that a waiting driver stays live, and stops when told', async () => {
  const { result } = renderHook(() => useRideSharing('r1', false));
  await act(async () => { result.current.start(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(65000); });
  const before = sent();
  expect(before).toBeGreaterThanOrEqual(2);
  await act(async () => { result.current.stop(); await vi.advanceTimersByTimeAsync(120000); });
  expect(sent()).toBe(before);
  expect(result.current.sharing).toBe(false);
});

it('keeps the driver signed in while the position is sent, although nobody touches the phone', async () => {
  localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, '1');
  const { result } = renderHook(() => useRideSharing('r1', false));
  await act(async () => { result.current.start(); await vi.advanceTimersByTimeAsync(16 * 60000); });
  expect(Date.now() - Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY))).toBeLessThan(60000);
  await act(async () => { result.current.stop(); });
  localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, '1');
  await act(async () => { await vi.advanceTimersByTimeAsync(16 * 60000); });
  expect(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)).toBe('1');
});

it('never disturbs a phone that is still looking for its first position', async () => {
  geo.watchPosition.mockImplementation(() => 1);
  const { result } = renderHook(() => useRideSharing('r1', false));
  await act(async () => { result.current.start(); await vi.advanceTimersByTimeAsync(120000); });
  expect(geo.watchPosition).toHaveBeenCalledTimes(1);
});

it('says at once that the line is cut, believes it only after an answer, and then fetches what was missed', async () => {
  const seen = [], onUpdate = vi.fn();
  const stop = subscribeToRideBooking({ bookingId: 'b', userId: 'u', onMessage: vi.fn(), onUpdate, onState: (s) => seen.push(s) });
  channel.say('SUBSCRIBED');
  window.dispatchEvent(new Event('offline'));
  expect(seen).toEqual([true, false]);
  supabase.realtime.pendingHeartbeatRef = '7';
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(5000);
  expect(seen.at(-1)).toBe(false);
  expect(onUpdate).not.toHaveBeenCalled();
  supabase.realtime.pendingHeartbeatRef = null;
  await vi.advanceTimersByTimeAsync(2000);
  expect(seen.at(-1)).toBe(true);
  expect(onUpdate).toHaveBeenCalledTimes(1); // the position has a line of its own: see liveJourney.test.jsx, 9 and 10
  stop();
  window.dispatchEvent(new Event('offline'));
  expect(seen.at(-1)).toBe(true);
});
