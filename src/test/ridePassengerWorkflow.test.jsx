import { getTodayIST } from '../utils/istDate';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RideMateFindPage from '../pages/ridemate/RideMateFindPage';
import RideMateRequestPage from '../pages/ridemate/RideMateRequestPage';
import RideMateRideDetailsPage from '../pages/ridemate/RideMateRideDetailsPage';
import { AuthContext } from '../context/AuthContext';
import { RideContext } from '../components/ridemate/rideContext';
import { AskHost } from '../components/ridemate/ui';
import { getRideContributions } from '../services/ridePaymentService';
import { RIDES } from './support/rideSamples';
import * as rideService from '../services/rideService';
import { getRideFlags } from '../services/rideBookingService';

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

vi.mock('../services/ridePaymentService', async (importOriginal) => ({ ...(await importOriginal()), getRideContributions: vi.fn() }));
vi.mock('../services/rideBookingService', async (importOriginal) => ({ ...(await importOriginal()), getRideFlags: vi.fn() }));
vi.mock('../components/ridemate/RideMap', () => ({ default: ({ vehicles }) => <div data-testid="map">{vehicles.map((v) => <button key={v.id} type="button" onClick={v.onSelect}>{v.label}</button>)}</div> }));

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
    getMyRideInvites: vi.fn(),
    declineRideInvite: vi.fn(),
  };
});

let mockUser = { id: 'user-1', college_verified: true };

function renderWithRouter(ui, initialEntries = ['/']) {
  return render(
    <AuthContext.Provider value={{ user: mockUser }}>
      <MemoryRouter initialEntries={initialEntries}>{ui}<AskHost /></MemoryRouter>
    </AuthContext.Provider>,
  );
}

const tomorrow = getTodayIST(new Date(Date.now() + 86400000));
async function searchFor() {
  fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
  fireEvent.click(screen.getByTestId('select-vja-Destination location'));
  fireEvent.click(screen.getByRole('button', { name: /Find a ride/i }));
}

describe('Phase 12C.4 Find a Ride, Request a Ride & Ride Details', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    mockUser = { id: 'user-1', college_verified: true };
    vi.mocked(getRideContributions).mockResolvedValue({});
    vi.mocked(getRideFlags).mockResolvedValue({ bookings_enabled: false });
    vi.mocked(rideService.getMyRideInvites).mockResolvedValue({ data: [], error: null });
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: [], error: null });
    vi.mocked(rideService.getMyPassengerRideRequests).mockResolvedValue({ data: [], error: null });
    vi.mocked(rideService.createPassengerRideRequest).mockResolvedValue({ data: { request_id: 'req-1', request_reference: 'REQ-101' }, error: null });
    vi.mocked(rideService.updatePassengerRideRequest).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.cancelPassengerRideRequest).mockResolvedValue({ data: {}, error: null });
  });

  it('validates missing and identical locations on RideMateFindPage', () => {
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByRole('button', { name: /Find a ride/i }));
    expect(screen.getByText(/Please select both pickup and destination/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-kl-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Find a ride/i }));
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

  it('shows real results with a masked number plate, and filters, sorts and maps them', async () => {
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: RIDES, error: null });
    vi.mocked(getRideContributions).mockResolvedValue({ c4: { share_paise: 12000, fee_paise: 2400, transaction_paise: 200 } });
    renderWithRouter(<RideMateFindPage />);
    await searchFor();
    expect(await screen.findByText(/AP 39 \*\* 1234/)).toBeInTheDocument();
    expect(screen.queryByText(/AP39AB1234|Exact Match/)).not.toBeInTheDocument();
    expect(screen.getByText('₹146')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 rides');

    fireEvent.click(within(screen.getByRole('group', { name: 'Vehicle Type' })).getByRole('radio', { name: /SUV|big car/i }));
    expect(screen.queryByText(/AP 39 \*\* 1234/)).not.toBeInTheDocument();
    expect(screen.getByText(/AP 39 \*\* 1122/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText(/AP 39 \*\* 1234/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect((await screen.findAllByRole('button', { name: /Arjun: KL University Main Gate to Vijayawada Junction/ })).length).toBeGreaterThan(0);
  });

  it('asks the server for the place, Indian time and seats that were chosen', async () => {
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByRole('button', { name: /^When/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    fireEvent.change(screen.getByLabelText('Time (IST)'), { target: { value: '09:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: /^Passengers/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase passengers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: /^When/ })).toHaveTextContent('Tomorrow, 9:30 am');
    expect(screen.getByRole('button', { name: /^Passengers/ })).toHaveTextContent('2 passengers');
    await searchFor();
    await screen.findByText(/No matching rides found yet/);
    expect(rideService.getMatchingRides).toHaveBeenCalledWith(expect.objectContaining({ pickupLat: 16.4419, destLat: 16.5186, desiredDepartureAt: `${tomorrow}T04:00:00.000Z`, requiredSeats: 2, offset: 0 }));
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
    fireEvent.click(screen.getByRole('button', { name: /Find a ride/i }));
    await screen.findByText(/No matching rides found yet\./i);

    fireEvent.click(screen.getByRole('button', { name: /Request a Ride/i }));
    await screen.findByText('Your journey');
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('KL University, Vaddeswaram');
  });

  it('handles backend failure on RideMateFindPage with Retry', async () => {
    vi.mocked(rideService.getMatchingRides).mockResolvedValue({ data: [], error: 'Service unavailable' });
    renderWithRouter(<RideMateFindPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Find a ride/i }));
    await screen.findByText(/Service unavailable/i);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows a ride with a masked number plate and no booking button while bookings are closed', async () => {
    vi.mocked(rideService.getRideDetails).mockResolvedValue({ data: RIDES[0], error: null });
    renderWithRouter(
      <Routes>
        <Route path="/customer/ridemate/rides/:rideId" element={<RideMateRideDetailsPage />} />
      </Routes>,
      ['/customer/ridemate/rides/c1'],
    );
    await screen.findByText('Ride RM-2026-101');
    expect(screen.getByText('AP 39 ** 1234')).toBeInTheDocument();
    expect(screen.getByText(/14\.2 km/i)).toBeInTheDocument();
    expect(screen.getByText(/28 mins/i)).toBeInTheDocument();
    expect(await screen.findByText('Seat requests are not open yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send request|Continue/ })).not.toBeInTheDocument();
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

  it('enforces multi-seat two-wheeler restriction, a future time, and submits/cancels the request', async () => {
    const saved = { id: 'req-1', status: 'OPEN', pickup_name: 'KL University, Vaddeswaram', destination_name: 'Vijayawada Junction', required_seats: 2, desired_departure_at: '2099-01-10T04:30:00Z', expires_at: '2099-01-10T06:30:00Z', created_at: new Date().toISOString() };
    renderWithRouter(<RideMateRequestPage />);
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    await screen.findByText(/Schedule & Seats/i);

    fireEvent.click(screen.getByRole('button', { name: 'Increase seats' }));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    fireEvent.change(screen.getByLabelText(/Leave at/), { target: { value: '00:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('The departure must be in the future (IST).');

    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    fireEvent.change(screen.getByLabelText(/Leave at/), { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    await screen.findByText(/Passenger Preferences/i);
    expect(screen.getByRole('option', { name: 'Motorcycle' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Your luggage'), { target: { value: 'medium' } });

    fireEvent.click(screen.getByRole('button', { name: /Review Request/i }));
    await screen.findByText(/Review & Submit Request/i);
    const submit = screen.getByRole('button', { name: /Submit Ride Request/i });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    vi.mocked(rideService.getMyPassengerRideRequests).mockResolvedValue({ data: [saved], error: null });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await screen.findByText(/Ride Request Submitted/i);
    expect(rideService.createPassengerRideRequest).toHaveBeenCalledTimes(1);
    expect(rideService.createPassengerRideRequest).toHaveBeenCalledWith(expect.objectContaining({ desiredDepartureAt: `${tomorrow}T04:30:00.000Z`, requiredSeats: 2, vehicle: null, luggage: 'medium' }));

    fireEvent.click(screen.getByRole('button', { name: /Cancel Request/i }));
    expect(rideService.cancelPassengerRideRequest).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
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

  it('shows the closed notice instead of a search while rides are off', () => {
    render(
      <RideContext.Provider value={{ flags: { public_rides_enabled: false }, counts: {}, refreshCounts: () => {}, role: 'passenger' }}>
        <MemoryRouter><RideMateFindPage /></MemoryRouter>
      </RideContext.Provider>,
    );
    expect(screen.queryByRole('button', { name: /Find a ride/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/not open/i);
    expect(rideService.getMatchingRides).not.toHaveBeenCalled();
  });
});
