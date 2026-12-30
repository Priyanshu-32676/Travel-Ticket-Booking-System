import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RideMateFindPage from '../pages/ridemate/RideMateFindPage';
import RideMateRequestPage from '../pages/ridemate/RideMateRequestPage';
import RideMateRideDetailsPage from '../pages/ridemate/RideMateRideDetailsPage';
import { AuthContext } from '../context/AuthContext';
import { getDevPreviewRides, isDevPreviewActive } from '../services/rideDevPreview';
import * as rideService from '../services/rideService';

const PICKUP_KL = {
  displayName: 'KL University, Vaddeswaram',
  formattedAddress: 'Vaddeswaram, Andhra Pradesh',
  latitude: 16.4419,
  longitude: 80.6226,
};

const DEST_VJA = {
  displayName: 'Vijayawada Junction',
  formattedAddress: 'Vijayawada, Andhra Pradesh',
  latitude: 16.5186,
  longitude: 80.6198,
};

vi.mock('../components/ridemate/RideMateLayout', () => ({
  default: ({ children }) => <div data-testid="ridemate-layout">{children}</div>,
}));

vi.mock('../components/ridemate/RideRouteMap', () => ({
  default: () => <div data-testid="ride-route-map">Map</div>,
}));

vi.mock('../components/ridemate/RideLocationSelector', () => ({
  default: ({ ariaLabel, value, onChange }) => (
    <div>
      <span data-testid={`loc-value-${ariaLabel}`}>{value?.displayName || ''}</span>
      <button type="button" data-testid={`select-kl-${ariaLabel}`} onClick={() => onChange(PICKUP_KL)}>KL</button>
      <button type="button" data-testid={`select-vja-${ariaLabel}`} onClick={() => onChange(DEST_VJA)}>VJA</button>
    </div>
  ),
}));

vi.mock('../services/rideDevPreview', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isDevPreviewActive: vi.fn(() => false),
  };
});

vi.mock('../services/rideService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getMatchingRides: vi.fn(),
    getRideDetails: vi.fn(),
    createPassengerRideRequest: vi.fn(),
    updatePassengerRideRequest: vi.fn(),
    cancelPassengerRideRequest: vi.fn(),
    getMyPassengerRideRequests: vi.fn(),
  };
});

let mockUser = { id: 'user-1', college_verified: true };

function renderWithRouter(ui, initialEntries = ['/']) {
  return render(
    <AuthContext.Provider value={{ user: mockUser }}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('Phase 12C.4 Find a Ride, Request a Ride & Ride Details', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    mockUser = { id: 'user-1', college_verified: true };
    vi.mocked(isDevPreviewActive).mockReturnValue(false);
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: [], error: null });
    vi.mocked(rideService.getMyPassengerRideRequests).mockResolvedValue({ data: [], error: null });
    vi.mocked(rideService.createPassengerRideRequest).mockResolvedValue({ data: { request_id: 'req-1', request_reference: 'REQ-101' }, error: null });
    vi.mocked(rideService.updatePassengerRideRequest).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.cancelPassengerRideRequest).mockResolvedValue({ data: {}, error: null });
  });

  it('validates missing and identical locations on RideMateFindPage', () => {
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByRole('button', { name: /Search Rides/i }));
    expect(screen.getByText(/Please select both pickup and destination/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-kl-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Search Rides/i }));
    expect(screen.getByText(/Pickup and destination cannot be identical/i)).toBeInTheDocument();
  });

  it('swaps pickup and destination locations on RideMateFindPage', () => {
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Swap locations/i }));
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('Vijayawada Junction');
    expect(screen.getByTestId('loc-value-Destination location')).toHaveTextContent('KL University, Vaddeswaram');
  });

  it('renders dev preview rides with masked registration and filters results', () => {
    vi.mocked(isDevPreviewActive).mockReturnValue(true);
    renderWithRouter(<RideMateFindPage />);
    expect(screen.getByText('RM-2026-101')).toBeInTheDocument();
    expect(screen.getByText('AP 39 ** 1234')).toBeInTheDocument();
    expect(screen.queryByText('AP39AB1234')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Vehicle Type/i), { target: { value: 'suv' } });
    expect(screen.queryByText('RM-2026-101')).not.toBeInTheDocument();
    expect(screen.getByText('RM-2026-104')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
    expect(screen.getByText('RM-2026-101')).toBeInTheDocument();
  });

  it('shows empty state when no matching rides exist and preserves data to Request a Ride', async () => {
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: [], error: null });
    renderWithRouter(
      <Routes>
        <Route path="/customer/ridemate/find" element={<RideMateFindPage />} />
        <Route path="/customer/ridemate/request" element={<RideMateRequestPage />} />
      </Routes>,
      ['/customer/ridemate/find'],
    );
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Search Rides/i }));
    await screen.findByText(/No matching rides found yet\./i);

    fireEvent.click(screen.getByRole('button', { name: /Request a Ride/i }));
    await screen.findByText(/Request a Ride — Journey/i);
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('KL University, Vaddeswaram');
  });

  it('handles backend failure on RideMateFindPage with Retry', async () => {
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: [], error: 'Service unavailable' });
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Search Rides/i }));
    await screen.findByText(/Service unavailable/i);
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });

  it('renders RideMateRideDetailsPage with masked registration and disabled Request to Join', async () => {
    vi.mocked(isDevPreviewActive).mockReturnValue(true);
    renderWithRouter(
      <Routes>
        <Route path="/customer/ridemate/rides/:rideId" element={<RideMateRideDetailsPage />} />
      </Routes>,
      ['/customer/ridemate/rides/preview-001'],
    );
    await screen.findByText('RM-2026-101');
    expect(screen.getByText('AP 39 ** 1234')).toBeInTheDocument();
    expect(screen.getByText(/14\.2 km/i)).toBeInTheDocument();
    expect(screen.getByText(/28 mins/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request to Join — Coming Soon/i })).toBeDisabled();
  });

  it('shows Ride Unavailable for cancelled or missing rides', async () => {
    vi.mocked(rideService.getRideDetails).mockResolvedValue({ data: null, error: 'Ride not found' });
    renderWithRouter(
      <Routes>
        <Route path="/customer/ridemate/rides/:rideId" element={<RideMateRideDetailsPage />} />
      </Routes>,
      ['/customer/ridemate/rides/unknown-id'],
    );
    await screen.findByText(/Ride Unavailable/i);
  });

  it('enforces multi-seat two-wheeler restriction, invalid window, and submits/cancels request', async () => {
    renderWithRouter(<RideMateRequestPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    await screen.findByText(/Schedule & Seats/i);

    fireEvent.change(screen.getByLabelText(/Required Passenger Seats/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Journey Date \(IST\)/i), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    expect(screen.getByText(/Earliest departure must be in the future/i)).toBeInTheDocument();

    const futureDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    fireEvent.change(screen.getByLabelText(/Journey Date \(IST\)/i), { target: { value: futureDate } });
    fireEvent.change(screen.getByLabelText(/Earliest Acceptable Departure/i), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText(/Latest Acceptable Departure/i), { target: { value: '11:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    await screen.findByText(/Passenger Preferences/i);

    const motoOption = screen.getByRole('option', { name: /Motorcycle/i });
    expect(motoOption).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Review Request/i }));
    await screen.findByText(/Review & Submit Request/i);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Submit Ride Request/i }));

    await screen.findByText(/Ride Request Submitted/i);
    expect(rideService.createPassengerRideRequest).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Cancel Request/i }));
    await waitFor(() => expect(rideService.cancelPassengerRideRequest).toHaveBeenCalledWith('req-1'));
  });

  it('isolates request drafts per authenticated user', () => {
    const { unmount } = renderWithRouter(<RideMateRequestPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('KL University, Vaddeswaram');
    unmount();

    mockUser = { id: 'user-2', college_verified: false };
    renderWithRouter(<RideMateRequestPage />);
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('');
  });

  it('provides 7+ realistic dev preview rides with stable timestamps', () => {
    const first = getDevPreviewRides();
    const second = getDevPreviewRides();
    expect(first.length).toBeGreaterThanOrEqual(7);
    expect(first[0].departure_at).toBe(second[0].departure_at);
    expect(first.some((r) => r.status === 'cancelled')).toBe(true);
    expect(first.some((r) => r.status === 'expired')).toBe(true);
    expect(first.some((r) => r.remaining_seats === 0)).toBe(true);
  });

  it('hides Exact Match badges when no search criteria are entered in preview mode', () => {
    vi.mocked(isDevPreviewActive).mockReturnValue(true);
    renderWithRouter(<RideMateFindPage />);
    expect(screen.queryByText('Exact Match')).not.toBeInTheDocument();
    expect(screen.getAllByText('Preview Ride').length).toBeGreaterThan(0);
  });
});
