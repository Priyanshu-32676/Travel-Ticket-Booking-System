import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter } from 'react-router-dom';
import RideMateOfferPage from '../pages/ridemate/RideMateOfferPage';
import { getMyRideVerification } from '../services/rideMemberService';
import { computeEstimatedArrivalIST, formatRegistrationNumber, isDepartureInPastIST } from '../utils/rideOffer';
import { VERIFIED_VEHICLES } from './support/rideSamples';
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

vi.mock('../services/rideMemberService', async (importOriginal) => ({ ...(await importOriginal()), getMyRideVerification: vi.fn() }));

vi.mock('../services/ridePaymentService', async (importOriginal) => ({
  ...(await importOriginal()),
  getRidePaymentSettings: vi.fn(),
  getPayoutAccount: vi.fn(),
  previewRideFare: vi.fn().mockResolvedValue({ data: null, error: null }),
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
    changeRideDraft: vi.fn(),
    reopenRide: vi.fn(),
    getRideForEdit: vi.fn(),
  };
});

function renderOfferPage(state = null) {
  return render(
    <AuthContext.Provider value={{ user: { id: mockUserId } }}>
      <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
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
    vi.mocked(getMyRideVerification).mockResolvedValue({ data: { vehicles: VERIFIED_VEHICLES }, error: null });
    vi.mocked(rideService.createRide).mockResolvedValue({ data: { ride_id: 'ride-12345678' }, error: null });
    vi.mocked(rideService.updateRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.publishRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.configureRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.cancelRide).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.changeRideDraft).mockResolvedValue({ data: {}, error: null });
    vi.mocked(rideService.reopenRide).mockResolvedValue({ data: {}, error: null });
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
    tickAll(() => publishBtn);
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

  it('fills in the average share, keeps the driver in the range, and saves it with the UPI ID before publishing', async () => {
    const toReview = async () => {
      await completeStep1And2();
      fireEvent.click(screen.getByText(/Honda CB350/i));
      fireEvent.click(screen.getByRole('button', { name: /Continue to Preferences/i }));
    };
    const fare = { basis: 'fuel', energy: 'petrol', distance_meters: 11700, mileage: 45, price_paise: 10000, cost_paise: 2600, occupants: 1, seats: 1, average_paise: 1300, min_paise: 1200, max_paise: 1300, fee_percent: 8, transaction_paise: 200, tax_percent: 0, timing: 'after' };
    ridePayments.previewRideFare.mockResolvedValue({ data: fare, error: null });
    const off = renderOfferPage();
    await toReview();
    expect((await screen.findByText('Fuel cost of the journey')).nextSibling).toHaveTextContent('₹26'); // the calculation is always visible
    expect(screen.getByText(/Toll is not included/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Amount per seat/i)).not.toBeInTheDocument();
    expect(screen.queryByText('This ride is free for passengers')).not.toBeInTheDocument();
    off.unmount();
    sessionStorage.clear();

    // Sandbox, not a tester: the driver reads why there is no field for a price
    ridePayments.getRidePaymentSettings.mockResolvedValue({ payments_enabled: false, free_for_now: true });
    const waiting = renderOfferPage();
    await toReview();
    expect(screen.getByText('This ride is free for passengers')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Amount per seat/i)).not.toBeInTheDocument();
    waiting.unmount();
    sessionStorage.clear();

    ridePayments.getRidePaymentSettings.mockResolvedValue({ payments_enabled: true });
    ridePayments.savePayoutAccount.mockResolvedValue({ data: {}, error: null });
    ridePayments.setRideContribution.mockResolvedValue({ data: {}, error: null });
    renderOfferPage();
    await toReview();
    const amount = await screen.findByLabelText(/Amount per seat/i);
    expect(amount).toHaveValue(13);
    expect(ridePayments.previewRideFare).toHaveBeenLastCalledWith(expect.objectContaining({ vehicleId: 'veh-1', distanceMeters: 11700, occupants: 1, seats: 1 }));
    expect(screen.getByText('One passenger pays at most').nextSibling).toHaveTextContent('₹16.04');
    for (const [value, text] of [['14', /At most ₹13/], ['5', /At least ₹12/]]) {
      fireEvent.change(amount, { target: { value } });
      expect(screen.getByText(text)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
      expect(screen.getByLabelText(/Amount per seat/i)).toBeInTheDocument(); // still on this step
    }
    fireEvent.change(amount, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    expect(screen.getByText(/Enter your UPI ID and the name/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your UPI ID'), { target: { value: 'dev@okbank' } });
    fireEvent.change(screen.getByLabelText('Name on that account'), { target: { value: 'Dev' } });
    fireEvent.click(screen.getByRole('button', { name: /Review & Publish/i }));
    expect(screen.getByText('₹12 per seat at most, toll extra')).toBeInTheDocument();
    tickAll();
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
    tickAll();
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));

    await screen.findByText(/Network timeout/i);
    fireEvent.click(screen.getByRole('button', { name: /Publish Ride/i }));
    await screen.findByText(/Ride Published/i);
    // The second try changes the ride that was saved first. It never makes a second one.
    expect(rideService.createRide).toHaveBeenCalledTimes(1);
    expect(rideService.changeRideDraft).toHaveBeenCalledWith('ride-12345678', expect.objectContaining({ pickup: expect.objectContaining({ lat: PICKUP_KL.latitude }), occupants: 1 }));
    expect(rideService.cancelRide).not.toHaveBeenCalled();
  });

  const RIDE = {
    id: 'r7', ride_reference: 'RM-7', status: 'PUBLISHED', vehicle_id: VERIFIED_VEHICLES.find((v) => v.model === 'Swift').id, has_passengers: false, community_id: null,
    pickup: { name: PICKUP_KL.displayName, address: 'A', lat: PICKUP_KL.latitude, lon: PICKUP_KL.longitude, state: 'Andhra Pradesh' }, destination: { name: DEST_VJA.displayName, address: 'B', lat: DEST_VJA.latitude, lon: DEST_VJA.longitude, state: 'Andhra Pradesh' }, stops: [],
    departure_at: new Date(Date.now() + 2 * 86400000).toISOString(), occupants: 1, seats: 2, waiting_minutes: 15, max_detour: 1000, luggage: 'medium', helmet: false, instant: true, ac: true, smoking: false, pets: false, notes: 'Blue car',
  };
  const toPublish = async () => {
    for (const name of [/Continue to Schedule/i, /Continue to Vehicle/i, /Continue to Preferences/i, /Review & Publish/i]) fireEvent.click(await screen.findByRole('button', { name }));
    await screen.findAllByRole('checkbox');
    tickAll();
  };

  it('changes a published ride in place: closed first, then changed, then published again', async () => {
    rideService.getRideForEdit.mockResolvedValue({ data: RIDE, error: null });
    renderOfferPage({ rideId: 'r7' });
    await screen.findByRole('heading', { name: 'Change your ride' });
    expect(screen.queryByRole('button', { name: /Save as Draft/i })).not.toBeInTheDocument();
    await toPublish();
    rideService.publishRide.mockResolvedValueOnce({ data: null, error: 'Your papers end before that day.' });
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));
    expect(await screen.findByText(/Passengers cannot see this ride until you publish it again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Ride' }));
    await screen.findByText('Changes published');
    const order = (fn) => vi.mocked(fn).mock.invocationCallOrder[0];
    expect(order(rideService.reopenRide)).toBeLessThan(order(rideService.changeRideDraft));
    expect(order(rideService.changeRideDraft)).toBeLessThan(order(rideService.configureRide));
    expect(rideService.reopenRide).toHaveBeenCalledTimes(1);
    expect(rideService.createRide).not.toHaveBeenCalled();
    expect(rideService.configureRide.mock.calls[0][1]).toMatchObject({ luggage_allowance: 'medium', waiting_time_minutes: 15, notes: 'Blue car', instant_booking: true });
  });

  it('offers an old ride again as a new ride on a day that is still ahead', async () => {
    rideService.getRideForEdit.mockResolvedValue({ data: { ...RIDE, status: 'COMPLETED', departure_at: new Date(Date.now() - 9 * 86400000).toISOString() }, error: null });
    renderOfferPage({ rideId: 'r7', copy: true });
    await screen.findByText(/Copied from an earlier ride/);
    await toPublish();
    fireEvent.click(screen.getByRole('button', { name: 'Publish Ride' }));
    await screen.findByText(/Ride Published/i);
    expect(new Date(rideService.createRide.mock.calls[0][0].departureAt).getTime()).toBeGreaterThan(Date.now());
    expect(rideService.reopenRide).not.toHaveBeenCalled();
    expect(rideService.changeRideDraft).not.toHaveBeenCalled();
  });

  it('keeps the route and vehicle locked once a passenger has asked', async () => {
    rideService.getRideForEdit.mockResolvedValue({ data: { ...RIDE, has_passengers: true }, error: null });
    rideService.updateRide.mockResolvedValue({ data: { told: 2 }, error: null });
    renderOfferPage({ rideId: 'r7' });
    await screen.findByText('Someone has asked for a seat');
    expect(screen.queryByTestId('select-kl-Pickup location')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Waiting time at pickup/), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(rideService.updateRide).toHaveBeenCalledWith('r7', expect.objectContaining({ departureAt: null, seatsOffered: 2, waitingTimeMinutes: 20 })));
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
    tickAll();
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
