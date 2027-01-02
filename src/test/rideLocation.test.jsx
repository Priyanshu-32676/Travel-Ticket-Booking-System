import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { autocompleteLocation, fetchRoadRoute, reverseGeocodeLocation } from '../services/locationService';
import { useState } from 'react';
import RideLocationAutocomplete from '../components/ridemate/RideLocationAutocomplete';
import RideMapPicker from '../components/ridemate/RideMapPicker';
import { RideContext } from '../components/ridemate/rideContext';
import RideMateLandingPage from '../pages/ridemate/RideMateLandingPage';
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));

describe('Phase 12C.1 Location Search, GPS & Map', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.test');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const answer = (body, status = 200) => vi.fn().mockResolvedValue({ status, ok: status < 400, json: async () => body });

  it('asks our own server, never Geoapify, and sends no provider key', async () => {
    const fetch = answer({ results: [{ displayName: 'Vijayawada', latitude: 16.5, longitude: 80.6 }] });
    vi.stubGlobal('fetch', fetch);
    expect((await autocompleteLocation('  Vijaya   wada ')).results[0].displayName).toBe('Vijayawada');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://project.test/functions/v1/ridemate_geo');
    expect(JSON.parse(init.body)).toEqual({ op: 'autocomplete', text: 'Vijaya wada' });
    expect(JSON.stringify(init)).not.toMatch(/geoapify/i);
    await autocompleteLocation('Vijaya wada');
    expect(fetch).toHaveBeenCalledTimes(1); // the second answer comes from memory
  });

  it('needs 3 characters, and keeps the exact chosen point', async () => {
    const fetch = answer({ results: [{ displayName: 'Shop', formattedAddress: 'Shop, Guntur', latitude: 16.29, longitude: 80.45 }] });
    vi.stubGlobal('fetch', fetch);
    expect(await autocompleteLocation('KL')).toEqual({ results: [], error: null });
    expect(fetch).not.toHaveBeenCalled();
    const { location } = await reverseGeocodeLocation(16.300123, 80.450456);
    expect(location).toMatchObject({ displayName: 'Shop', latitude: 16.300123, longitude: 80.450456 });
  });

  it('returns distance, time and line for a route', async () => {
    const route = { distanceMeters: 267600, durationSeconds: 14520, coordinates: [[16.5, 80.6], [17.4, 78.5]] };
    vi.stubGlobal('fetch', answer({ route }));
    expect(await fetchRoadRoute([{ latitude: 16.5, longitude: 80.6 }, { latitude: 17.4, longitude: 78.5 }])).toEqual({ route, others: [], error: null });
    const others = [{ ...route, distanceMeters: 281000 }];
    vi.stubGlobal('fetch', answer({ route, others }));
    expect((await fetchRoadRoute([{ latitude: 16.6, longitude: 80.6 }, { latitude: 17.4, longitude: 78.5 }])).others).toEqual(others);
    expect((await fetchRoadRoute([{ latitude: 1, longitude: 1 }])).error).toMatch(/two valid/);
  });

  it.each([
    [429, 'RATE_LIMITED', /wait a minute/], [503, 'QUOTA_REACHED', /very busy/], [400, 'OUTSIDE_INDIA', /inside India/],
    [404, 'NO_ROUTE', /No road route/], [503, 'SERVICE_UNAVAILABLE', /not available right now/],
  ])('explains %s %s in plain words', async (status, code, text) => {
    vi.stubGlobal('fetch', answer({ error: code }, status));
    expect((await autocompleteLocation(`Place ${code}`)).error).toMatch(text);
  });

  it('survives a lost connection, and passes a cancelled search on', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect((await reverseGeocodeLocation(16.5, 80.6)).error).toMatch(/Check your connection/);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')));
    await expect(autocompleteLocation('Hyderabad', { signal: AbortSignal.abort() })).rejects.toThrow('x');
  });

  it('gives up on a lost request after 15 seconds, and cancels at once when asked', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((url, { signal }) => new Promise((_, reject) => {
      const no = () => reject(new DOMException('stopped', 'AbortError'));
      if (signal.aborted) no();
      signal.addEventListener('abort', no);
    })));
    const lost = reverseGeocodeLocation(17.1, 81.1);
    await vi.advanceTimersByTimeAsync(15000);
    expect(await lost).toEqual({ location: null, error: expect.stringMatching(/Check your connection/) });
    const ctrl = new AbortController();
    const cancelled = expect(autocompleteLocation('Rajahmundry', { signal: ctrl.signal })).rejects.toThrow('stopped');
    await vi.advanceTimersByTimeAsync(100);
    ctrl.abort();
    await cancelled;
    vi.useRealTimers();
  });

  it('keeps what is typed when a chosen place is edited, and empties when the place is removed', () => {
    function Field() {
      const [v, setV] = useState({ displayName: 'Guntur' });
      return <><RideLocationAutocomplete value={v} onSelect={setV} onClear={() => setV(null)} ariaLabel="Place" /><button type="button" onClick={() => setV({ displayName: 'Tenali' })}>pick</button><button type="button" onClick={() => setV(null)}>remove</button></>;
    }
    render(<Field />);
    const input = screen.getByLabelText('Place');
    fireEvent.change(input, { target: { value: 'Guntu' } });
    expect(input.value).toBe('Guntu');
    fireEvent.click(screen.getByText('pick'));
    expect(input.value).toBe('Tenali');
    fireEvent.click(screen.getByText('remove'));
    expect(input.value).toBe('');
  });

  it('never confirms the previous place after the pin moved to one without an address', async () => {
    vi.stubGlobal('fetch', answer({ error: 'PROVIDER_UNAVAILABLE' }, 503));
    vi.stubGlobal('navigator', { ...navigator, userAgent: navigator.userAgent, geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 17, longitude: 79 } }) } });
    render(<RideMapPicker initialLocation={{ latitude: 16.5, longitude: 80.6, formattedAddress: 'Old place' }} onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Confirm Location' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Locate Me/ }));
    expect(await screen.findByText(/not available right now/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Location' })).toBeDisabled();
    vi.unstubAllGlobals();
  });

  it('renders RideMateLandingPage with Use current location, Choose on map, and Swap', () => {
    render(
      <MemoryRouter>
        <RideContext.Provider value={{ flags: { public_rides_enabled: true }, counts: {}, refreshCounts: () => {}, role: 'passenger' }}><RideMateLandingPage /></RideContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getAllByText(/Use current location/i).length).toBe(2);
    expect(screen.getAllByText(/Choose on map/i).length).toBe(2);
    const swapBtn = screen.getByRole('button', { name: /Swap locations/i });
    fireEvent.click(swapBtn);
    expect(swapBtn).toBeInTheDocument();
  });
});
