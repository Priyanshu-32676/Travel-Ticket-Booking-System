import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { autocompleteLocation, fetchRoadRoute, normalizeGeoapifyFeature, reverseGeocodeLocation } from '../services/geoapifyService';
import RideMateLandingPage from '../pages/ridemate/RideMateLandingPage';
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));

describe('Phase 12C.1 Location Search, GPS & Map', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('normalizes Geoapify feature into standard location object', () => {
    const norm = normalizeGeoapifyFeature({
      properties: {
        name: 'KL University',
        formatted: 'KL University, Vaddeswaram, Andhra Pradesh',
        lat: 16.4419,
        lon: 80.6226,
        city: 'Vaddeswaram',
        state: 'Andhra Pradesh',
        postcode: '522502',
        country_code: 'in',
        place_id: 'place-123',
      },
    });
    expect(norm.displayName).toBe('KL University');
    expect(norm.latitude).toBe(16.4419);
    expect(norm.longitude).toBe(80.6226);
    expect(norm.countryCode).toBe('in');
    expect(norm.source).toBe('geoapify');
  });

  it('enforces minimum 3 characters and handles missing API key', async () => {
    const short = await autocompleteLocation('KL');
    expect(short.results).toEqual([]);
    expect(short.error).toBeNull();

    vi.stubEnv('VITE_GEOAPIFY_API_KEY', '');
    const missing = await autocompleteLocation('Vijayawada');
    expect(missing.error).toMatch(/missing API key/i);

    const revMissing = await reverseGeocodeLocation(16.5, 80.6);
    expect(revMissing.error).toMatch(/not configured/i);

    const routeMissing = await fetchRoadRoute([{ latitude: 16.5, longitude: 80.6 }, { latitude: 16.4, longitude: 80.6 }]);
    expect(routeMissing.error).toMatch(/not configured/i);
  });

  it('handles HTTP 429 rate limiting gracefully', async () => {
    vi.stubEnv('VITE_GEOAPIFY_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 429, ok: false }));
    const res = await autocompleteLocation('Hyderabad');
    expect(res.error).toMatch(/Too many location requests/i);
  });

  it('renders RideMateLandingPage with Use current location, Choose on map, and Swap', () => {
    render(
      <MemoryRouter>
        <RideMateLandingPage />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/Use current location/i).length).toBe(2);
    expect(screen.getAllByText(/Choose on map/i).length).toBe(2);
    const swapBtn = screen.getByRole('button', { name: /Swap locations/i });
    fireEvent.click(swapBtn);
    expect(swapBtn).toBeInTheDocument();
  });
});
