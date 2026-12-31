import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RideMateOfferPage from '../pages/ridemate/RideMateOfferPage';
import { getMyRideDocuments } from '../services/rideDocumentService';
import { computeEstimatedArrivalIST, formatRegistrationNumber, isDepartureInPastIST } from '../utils/rideOffer';
import { DOCUMENTS, VEHICLES } from './support/rideSamples';
import * as rideVehicleService from '../services/rideVehicleService';
import * as ridePayments from '../services/ridePaymentService';
import * as rideService from '../services/rideService';
import { AuthContext } from '../context/AuthContext';

let mockRouteBehavior = { status: 'success', distanceMeters: 11700, durationSeconds: 660 };
let mockUserId = 'user-1';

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
  default: function MockRideRouteMap({ pickup, destination, onRouteStateChange }) {
    const key = pickup?.latitude && destination?.latitude
      ? `${pickup.latitude.toFixed(5)},${pickup.longitude.toFixed(5)}|${destination.latitude.toFixed(5)},${destination.longitude.toFixed(5)}`
      : '';
    useEffect(() => {
      if (!key || !onRouteStateChange) return;
      if (mockRouteBehavior.status === 'error') {
        onRouteStateChange({
          distanceMeters: null,
          durationSeconds: null,
          routeGeometry: null,
          routeStatus: 'error',
          routeError: 'Routing failed',
          routeKey: key,
        });
      } else if (mockRouteBehavior.status === 'success') {
        onRouteStateChange({
          distanceMeters: mockRouteBehavior.distanceMeters,
          durationSeconds: mockRouteBehavior.durationSeconds,
          routeGeometry: [],
          routeStatus: 'success',
          routeError: '',
          routeKey: key,
        });
      }
    }, [key, onRouteStateChange]);
    return (
      <div data-testid="ride-route-map">
        {pickup?.displayName} -&gt; {destination?.displayName}
      </div>
    );
  },
}));

vi.mock('../components/ridemate/RideLocationSelector', () => ({
  default: ({ ariaLabel, value, onChange }) => (
    <div>
      <span data-testid={`loc-value-${ariaLabel}`}>{value?.displayName || ''}</span>
      <button
        type="button"
        data-testid={`select-kl-${ariaLabel}`}
        onClick={() => onChange(PICKUP_KL)}
      >
        Select KL ({ariaLabel})
      </button>
      <button
        type="button"
        data-testid={`select-vja-${ariaLabel}`}
        onClick={() => onChange(DEST_VJA)}
      >
        Select VJA ({ariaLabel})
      </button>
    </div>
  ),
}));

vi.mock('../services/rideDocumentService', async (importOriginal) => ({ ...(await importOriginal()), getMyRideDocuments: vi.fn() }));

vi.mock('../services/rideVehicleService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getMyRideVehicles: vi.fn(),
  };
});

vi.mock('../services/ridePaymentService', async (importOriginal) => ({
  ...(await importOriginal()),
  getRidePaymentSettings: vi.fn(),
  getPayoutAccount: vi.fn(),
  savePayoutAccount: vi.fn(),
  setRideContribution: vi.fn(),
}));

vi.mock('../services/rideService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createRide: vi.fn(),
    updateRide: vi.fn(),
    publishRide: vi.fn(),
    configureRide: vi.fn(),
    cancelRide: vi.fn(),
  };
});

function renderOfferPage() {
  return render(
    <AuthContext.Provider value={{ user: { id: mockUserId } }}>
      <MemoryRouter>
        <RideMateOfferPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

async function completeStep1And2() {
  fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
  fireEvent.click(screen.getByTestId('select-vja-Destination location'));
  fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
  await screen.findByText(/Schedule Your Journey/i);
  fireEvent.click(screen.getByRole('button', { name: /Continue to Vehicle/i }));
  await screen.findByText(/Select Vehicle & Seats/i);
}

describe('RideMateOfferPage behavioral workflow', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    mockRouteBehavior = { status: 'success', distanceMeters: 11700, durationSeconds: 660 };
    mockUserId = 'user-1';
    ridePayments.getRidePaymentSettings.mockResolvedValue({ payments_enabled: false });
    ridePayments.getPayoutAccount.mockResolvedValue(null);
    vi.mocked(getMyRideDocuments).mockResolvedValue({ data: DOCUMENTS, error: null });
    vi.mocked(rideVehicleService.getMyRideVehicles).mockResolvedValue({
      data: VEHICLES,
      error: null,
    });
    vi.mocked(rideService.createRide).mockResolvedValue({ data: { ride_id: 'ride-12345678' }, error: null });
    vi.mocked(rideService.updateRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.publishRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.configureRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.cancelRide).mockResolvedValue({ data: {}, error: null });
  });

  it('rejects missing pickup on Step 01', () => {
    renderOfferPage();
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    expect(screen.getByText(/Please select a valid pickup location/i)).toBeInTheDocument();
    expect(screen.getByText(/Plan Your Route/i)).toBeInTheDocument();
  });

  it('rejects missing destination on Step 01', () => {
    renderOfferPage();
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    expect(screen.getByText(/Please select a valid destination location/i)).toBeInTheDocument();
    expect(screen.getByText(/Plan Your Route/i)).toBeInTheDocument();
  });

  it('rejects identical pickup and destination locations', () => {
    renderOfferPage();
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-kl-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    expect(screen.getByText(/Pickup and destination must be different/i)).toBeInTheDocument();
  });

  it('preserves route across steps and Back/Continue navigation', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
    await screen.findByText(/Schedule Your Journey/i);
    fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
    await screen.findByText(/Plan Your Route/i);
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('KL University, Vaddeswaram');
    expect(screen.getByTestId('loc-value-Destination location')).toHaveTextContent('Vijayawada Junction');
  });

  it('rejects past departure timestamps in IST', async () => {
    renderOfferPage();
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    fireEvent.click(screen.getByTestId('select-vja-Destination location'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Schedule/i }));
    await screen.findByText(/Schedule Your Journey/i);

    fireEvent.change(screen.getByLabelText(/Journey Date \(IST\)/i), { target: { value: '2020-01-01' } });
    fireEvent.change(screen.getByLabelText(/Departure Time \(IST\)/i), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Vehicle/i }));

    expect(screen.getByText(/Departure date and time must be in the future \(IST\)/i)).toBeInTheDocument();
    expect(isDepartureInPastIST('2020-01-01', '09:00')).toBe(true);
  });

  it('computes midnight and next-day arrival in IST', () => {
    const arrival = computeEstimatedArrivalIST('2026-12-29', '23:30', 3600);
    expect(arrival?.isNextDay).toBe(true);
    expect(arrival?.fullLabel).toContain('(Next day)');
  });

  it('requires explicit vehicle selection before continuing Step 03', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    expect(screen.getByText(/Please select an approved, eligible vehicle/i)).toBeInTheDocument();
  });

  it('computes five-seater dynamic capacity and disables limits', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Maruti Suzuki Swift/i));
    expect(screen.getByText(/Total registered capacity:/i).parentElement).toHaveTextContent('5');
    expect(screen.getByText(/Available passenger seats:/i).parentElement).toHaveTextContent('4');
    fireEvent.click(screen.getByRole('button', { name: /Increase occupants/i }));
    expect(screen.getByText(/Available passenger seats:/i).parentElement).toHaveTextContent('3');
  });

  it('computes seven-seater SUV dynamic capacity', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Toyota Innova Crysta/i));
    expect(screen.getByText(/Total registered capacity:/i).parentElement).toHaveTextContent('7');
    expect(screen.getByText(/Available passenger seats:/i).parentElement).toHaveTextContent('6');
  });

  it('enforces motorcycle passenger limit of 1 seat', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    expect(screen.getByRole('button', { name: /Increase seats offered/i })).toBeDisabled();
  });

  it('disables pending vehicle selection', async () => {
    renderOfferPage();
    await completeStep1And2();
    const pendingBtn = screen.getByText(/Hyundai Creta/i).closest('button');
    expect(pendingBtn).toBeDisabled();
  });

  it('disables expired insurance vehicle selection', async () => {
    renderOfferPage();
    await completeStep1And2();
    const expiredBtn = screen.getByText(/Tata Nexon/i).closest('button');
    expect(expiredBtn).toBeDisabled();
    expect(screen.getByText(/Expired Insurance/i)).toBeInTheDocument();
  });

  it('recalculates capacity when switching vehicles', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Toyota Innova Crysta/i));
    expect(screen.getByText(/Total registered capacity:/i).parentElement).toHaveTextContent('7');
    fireEvent.click(screen.getByText(/Honda CB350/i));
    expect(screen.getByText(/Total registered capacity:/i).parentElement).toHaveTextContent('2');
  });

  it('requires safety declaration before Publish Ride is enabled', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    await screen.findByText(/Ride Preferences/i);
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    await screen.findByText(/Review & Publish Ride/i);

    const publishBtn = screen.getByRole('button', { name: /Publish Ride/i });
    expect(publishBtn).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(publishBtn).toBeEnabled();
  });

  it('allows editing sections from Review page', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    await screen.findByText(/Review & Publish Ride/i);

    const editButtons = screen.getAllByRole('button', { name: /Edit/i });
    fireEvent.click(editButtons[0]);
    expect(screen.getByText(/Plan Your Route/i)).toBeInTheDocument();
  });

  it('preserves Save as Draft separately from Publish Ride', async () => {
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));

    fireEvent.click(screen.getByRole('button', { name: /Save as Draft/i }));
    await waitFor(() => expect(rideService.createRide).toHaveBeenCalledTimes(1));
    expect(rideService.publishRide).not.toHaveBeenCalled();
  });

  it('saves the petrol share and UPI ID before publishing, and hides both while payments are off', async () => {
    const toReview = async () => {
      await completeStep1And2();
      fireEvent.click(screen.getByText(/Honda CB350/i));
      fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    };
    const off = renderOfferPage();
    await toReview();
    expect(screen.queryByText('Petrol and toll share')).not.toBeInTheDocument();
    off.unmount();
    sessionStorage.clear();

    ridePayments.getRidePaymentSettings.mockResolvedValue({ payments_enabled: true, car_paise_per_km: 800, two_wheeler_paise_per_km: 250 });
    ridePayments.savePayoutAccount.mockResolvedValue({ data: {}, error: null });
    ridePayments.setRideContribution.mockResolvedValue({ data: {}, error: null });
    renderOfferPage();
    await toReview();
    expect(await screen.findByText(/At most ₹14 for this trip/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Amount per seat/i), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Your UPI ID'), { target: { value: 'dev@okbank' } });
    fireEvent.change(screen.getByLabelText('Name on that account'), { target: { value: 'Dev' } });
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    expect(screen.getByText('₹12 per seat')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));
    await screen.findByText(/Ride Published/i);
    expect(ridePayments.savePayoutAccount).toHaveBeenCalledWith({ upi: 'dev@okbank', name: 'Dev' });
    expect(ridePayments.setRideContribution).toHaveBeenCalledWith('ride-12345678', 12);
    expect(ridePayments.setRideContribution.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(rideService.publishRide).mock.invocationCallOrder[0]);
  });

  it('allows retry after failed publication', async () => {
    vi.mocked(rideService.publishRide)
      .mockResolvedValueOnce({ data: null, error: 'Network timeout' })
      .mockResolvedValueOnce({ data: {}, error: null });

    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));

    await screen.findByText(/Network timeout/i);
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));
    await screen.findByText(/Ride Published/i);
  });

  it('shows the plate in groups and publishes only through the server', async () => {
    expect(formatRegistrationNumber('AP39AB1234')).toBe('AP 39 AB 1234');
    renderOfferPage();
    await completeStep1And2();
    expect(screen.getByText('AP 39 AB 1234', { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    expect(rideService.createRide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));
    await screen.findByText(/Ride Published/i);
    expect(rideService.createRide).toHaveBeenCalledTimes(1);
    expect(rideService.publishRide).toHaveBeenCalledTimes(1);
  });

  it('synchronizes map route distance and duration to Live Summary and Step 05 Review', async () => {
    renderOfferPage();
    await completeStep1And2();
    expect(screen.getAllByText('11.7 km').length).toBeGreaterThan(0);
    expect(screen.getAllByText('11 mins').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    await screen.findByText(/Review & Publish Ride/i);

    expect(screen.getAllByText('11.7 km').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('11 mins').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Calculating\.\.\./i)).not.toBeInTheDocument();
  });

  it('does not remain Calculating when routing fails', async () => {
    mockRouteBehavior = { status: 'error' };
    renderOfferPage();
    await completeStep1And2();
    fireEvent.click(screen.getByText(/Honda CB350/i));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    await screen.findByText(/Review & Publish Ride/i);

    expect(screen.queryByText(/Calculating\.\.\./i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Unavailable/i).length).toBeGreaterThan(0);
  });

  it('scopes saved drafts to authenticated user so account switching does not expose drafts', () => {
    const { unmount } = renderOfferPage();
    fireEvent.click(screen.getByTestId('select-kl-Pickup location'));
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('KL University, Vaddeswaram');
    unmount();

    mockUserId = 'user-2';
    renderOfferPage();
    expect(screen.getByTestId('loc-value-Pickup location')).toHaveTextContent('');
  });
});
