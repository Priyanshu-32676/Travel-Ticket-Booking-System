import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import RideBookingForm from '../components/ridemate/RideBookingForm';
import RideConversation from '../components/ridemate/RideConversation';
import RideAdminCleanup from '../components/ridemate/RideAdminCleanup';
import { AskHost } from '../components/ridemate/ui';
import RideMateBookingPage from '../pages/ridemate/RideMateBookingPage';
import RideMateMyRidesPage from '../pages/ridemate/RideMateMyRidesPage';
import { RideGeoPanel, RideReportsPanel, RideReviewsPanel } from '../components/ridemate/RideAdminPanels';
import RideSettingsPanel from '../components/ridemate/RideAdminSettings';
import * as service from '../services/rideBookingService';
import * as payments from '../services/ridePaymentService';
import * as rideService from '../services/rideService';
import { readableRideError } from '../services/rideRpc';
import { explainMatch, luggageCode, meetingAdvice, repeatDates } from '../utils/rideFormat';

vi.mock('../services/rideBookingService');
vi.mock('../services/rideService');
vi.mock('../services/ridePaymentService', async (original) => {
  const real = await original();
  return { ...Object.fromEntries(Object.keys(real).map((k) => [k, vi.fn()])), rupees: real.rupees };
});
vi.mock('../components/ridemate/RideMateLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../components/ridemate/RideRouteMap', () => ({ default: () => <div data-testid="map" /> }));
vi.mock('../components/ridemate/RideLocationSelector', () => ({ default: ({ ariaLabel, value }) => <span>{ariaLabel}: {value?.displayName}</span> }));

const VJA = { displayName: 'Benz Circle', latitude: 16.5, longitude: 80.64 };
const NAL = { displayName: 'Nalgonda', latitude: 17.2, longitude: 79.2 };
const booking = (over = {}) => ({
  id: 'b1', booking_reference: 'RB-1', ride_id: 'r1', role: 'passenger', status: 'CONFIRMED', seats: 1, pickup_name: 'Benz Circle', drop_name: 'Nalgonda',
  pickup_lat: 16.5, pickup_lon: 80.64, drop_lat: 17.2, drop_lon: 79.2, departure_at: '2027-01-10T05:00:00Z', waiting_time_minutes: 10,
  vehicle: 'White Maruti Dzire', registration: 'AP39CD5678', other: { name: 'Dev', rating: null, review_count: 0 }, unread: 0, reviewed: false, ...over,
});

function openBooking(over) {
  service.getRideBooking.mockResolvedValue({ data: booking(over), error: null });
  return render(
    <AuthContext.Provider value={{ user: { id: 'u1' } }}>
      <MemoryRouter initialEntries={['/customer/ridemate/bookings/b1']}>
        <Routes><Route path="/customer/ridemate/bookings/:bookingId" element={<RideMateBookingPage />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

// Answers the question that opens in place of window.prompt.
async function answer(text, button) {
  const box = await screen.findByRole('dialog');
  if (text) fireEvent.change(within(box).getByRole('textbox'), { target: { value: text } });
  fireEvent.click(within(box).getByRole('button', { name: button }));
}

beforeEach(() => {
  vi.resetAllMocks();
  service.getRideFlags.mockResolvedValue({ bookings_enabled: true, chat_enabled: true, live_location_enabled: true });
  service.getRideMessages.mockResolvedValue({ data: [], error: null });
  service.getRideTrack.mockResolvedValue({ data: null, error: null });
  service.subscribeToRideTrack.mockReturnValue(() => {});
  service.subscribeToRideBooking.mockReturnValue(() => {});
  payments.getRideContributions.mockResolvedValue({});
  payments.getRideBookingPayment.mockResolvedValue({ data: { amount_paise: 0 }, error: null });
});

describe('seat request form', () => {
  const show = (ride) => render(
    <MemoryRouter initialEntries={['/r']}>
      <Routes>
        <Route path="/r" element={<RideBookingForm ride={{ id: 'r1', vehicle_type: 'sedan', remaining_seats: 3, ...ride }} initial={{ pickup: VJA, destination: NAL, requiredSeats: 2 }} />} />
        <Route path="/customer/ridemate/bookings/:id" element={<p>Booking opened</p>} />
      </Routes>
    </MemoryRouter>,
  );

  it('sends the same request key when the person tries again', async () => {
    service.requestRideBooking.mockResolvedValueOnce({ data: null, error: 'Network problem' }).mockResolvedValueOnce({ data: { booking_id: 'b1' }, error: null });
    show();
    const next = await screen.findByRole('button', { name: 'Continue' });
    fireEvent.click(next);
    fireEvent.click(next);
    const send = screen.getByRole('button', { name: 'Send request' });
    fireEvent.click(send);
    expect(screen.getByRole('alert')).toHaveTextContent('confirm every point');
    expect(service.requestRideBooking).not.toHaveBeenCalled();
    const boxes = screen.getAllByRole('checkbox');
    boxes.forEach((b) => expect(b).not.toBeChecked());
    fireEvent.click(boxes[0]);
    fireEvent.click(send);
    expect(service.requestRideBooking).not.toHaveBeenCalled(); // one point is not enough
    boxes.slice(1).forEach((b) => fireEvent.click(b));
    fireEvent.click(send);
    await screen.findByText('Network problem');
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByText('Booking opened');
    const [first, second] = service.requestRideBooking.mock.calls.map(([a]) => a);
    expect(first).toMatchObject({ rideId: 'r1', seats: 2, pickup: VJA, drop: NAL });
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it('offers one seat on a two-wheeler', async () => {
    show({ vehicle_type: 'scooter', remaining_seats: 1 });
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText(/carry one passenger/i);
    expect(screen.queryByRole('button', { name: 'Increase seats' })).not.toBeInTheDocument();
  });

  it('says so when bookings are switched off', async () => {
    service.getRideFlags.mockResolvedValue({});
    show();
    await screen.findByText(/not open yet/i);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('booking page', () => {
  it('shows the passenger the plate and a start code, and no driver buttons', async () => {
    service.issueRideStartCode.mockResolvedValue({ data: { code: '042917' }, error: null });
    openBooking();
    await screen.findByText('AP 39 CD 5678');
    expect(screen.queryByRole('button', { name: /arrived/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show start code' }));
    expect(await screen.findByText(/042917|042 917/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call 112/ })).toHaveAttribute('href', 'tel:112');
  });

  it('starts the ride only through the code check', async () => {
    service.verifyRideStartCode.mockResolvedValue({ data: { verified: true }, error: null });
    openBooking({ role: 'driver', status: 'DRIVER_ARRIVED', arrived_at: new Date().toISOString() });
    const start = await screen.findByRole('button', { name: 'Start ride' });
    expect(start).toBeDisabled();
    expect(screen.queryByRole('button', { name: /did not come/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/6-digit start code/i), { target: { value: '04a2917' } });
    fireEvent.click(start);
    await waitFor(() => expect(service.verifyRideStartCode).toHaveBeenCalledWith('b1', '042917'));
  });

  it('a passenger may question a wrong no-show, once', async () => {
    service.openRideDispute.mockResolvedValue({ data: {}, error: null });
    openBooking({ status: 'NO_SHOW', departure_at: new Date(Date.now() - 3600000).toISOString() });
    render(<AskHost />);
    fireEvent.click(await screen.findByRole('button', { name: 'This result is wrong' }));
    await screen.findByRole('dialog');
    tickAll(() => screen.getByRole('button', { name: 'Send' }));
    await answer('I waited at the gate', 'Send');
    await waitFor(() => expect(service.openRideDispute).toHaveBeenCalledWith('b1', 'I waited at the gate'));
    cleanup();
    openBooking({ status: 'NO_SHOW', dispute: { status: 'OPEN', mine: true, report_reference: 'RS-9' } });
    expect(await screen.findByText(/Reference RS-9/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'This result is wrong' })).not.toBeInTheDocument();
  });

  it('tells the passenger when the driver sets off', async () => {
    service.advanceRideBooking.mockResolvedValue({ data: {}, error: null });
    openBooking({ role: 'driver', status: 'CONFIRMED', departure_at: new Date(Date.now() + 3600000).toISOString() });
    fireEvent.click(await screen.findByRole('button', { name: 'I am on the way' }));
    await waitFor(() => expect(service.advanceRideBooking).toHaveBeenCalledWith('b1', 'DRIVER_ARRIVING'));
  });

  it('never calls an old position live', async () => {
    service.getRideTrack.mockResolvedValue({ data: { now: new Date().toISOString(), position: { lat: 16.5, lon: 80.6, seq: 1, accuracy_meters: 9, updated_at: new Date(Date.now() - 5 * 60000).toISOString() }, route: null, trail: [] }, error: null });
    openBooking();
    await screen.findByText(/^Not live/);
    expect(screen.queryByText(/^Live ·/)).not.toBeInTheDocument();
  });

  it('closes chat after the ride but keeps the history', async () => {
    service.getRideMessages.mockResolvedValue({ data: [{ id: 'm1', sender_id: 'u2', body: 'On my way', created_at: '2027-01-10T05:00:00Z' }], error: null });
    service.getRideBooking.mockResolvedValue({ data: booking({ status: 'COMPLETED' }), error: null });
    render(<AuthContext.Provider value={{ user: { id: 'u1' } }}><MemoryRouter><RideConversation bookingId="b1" /></MemoryRouter></AuthContext.Provider>);
    await screen.findByText('On my way');
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    expect(service.markRideMessagesRead).toHaveBeenCalledWith('b1');
  });
});

it('My Rides separates open requests from history', async () => {
  service.getMyRideBookings.mockImplementation(async (role) => ({ data: role === 'driver' ? [booking({ id: 'd1', role: 'driver', status: 'REQUESTED', other: { name: 'Anita' } })] : [booking({ status: 'COMPLETED' })], error: null }));
  service.getRideUpdates.mockResolvedValue({ data: [], error: null });
  rideService.getMyRides.mockResolvedValue({ data: [], error: null });
  render(<MemoryRouter><RideMateMyRidesPage /></MemoryRouter>);
  await screen.findByText('You have no upcoming bookings.');
  fireEvent.click(screen.getByRole('tab', { name: /Seat requests/ }));
  expect(screen.getByText('Anita')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'History' }));
  expect(screen.getByText('Completed')).toBeInTheDocument();
});

it('the clean-up shows what is due, counts on request, and deletes only after a reason', async () => {
  const run = { id: 2, ran_at: new Date().toISOString(), dry_run: true, by_hand: false, counts: { files: 3, drafts: 1 } };
  service.getRideCleanup.mockResolvedValue({ data: { enabled: false, runs: [run], jobs: [{ name: 'ridemate-clean-up-nightly', last_at: run.ran_at, last_status: 'failed', failed: 2 }] }, error: null });
  service.previewRideCleanup.mockResolvedValue({ data: { dry_run: true, counts: { files: 9 } }, error: null });
  service.setRideFeatureFlag.mockResolvedValue({ data: {}, error: null });
  render(<><RideAdminCleanup /><AskHost /></>);
  expect(await screen.findByText('Only counts')).toBeInTheDocument();
  expect(screen.getByText('4 due, nothing deleted')).toBeInTheDocument();
  expect(screen.getByText('2 failed in 7 days')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Count now' }));
  expect(await screen.findByRole('cell', { name: '9' })).toBeInTheDocument();
  expect(service.setRideFeatureFlag).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete every night' }));
  await answer('Agreed with the owner', 'Delete every night');
  await waitFor(() => expect(service.setRideFeatureFlag).toHaveBeenCalledWith('cleanup_enabled', true, 'Agreed with the owner'));
});

it('admin switches ask once, and keep the reason when there is one', async () => {
    payments.getPaymentTesters.mockResolvedValue({ data: [], error: null });
    payments.getGatewayState.mockResolvedValue({ data: { test: 'ready', live: 'ready' }, error: null });
  service.getGeoUsage.mockResolvedValue({ data: { limit: 2700, paused: false, months: [{ month: new Date().toISOString().slice(0, 7), op: 'route', calls: 340 }, { month: '2026-01', op: 'route', calls: 9 }], days: [{ day: new Date().toISOString().slice(0, 10), credits: 2200, cache_hits: 40, limited: 3, quota_refused: 0, errors: 1 }] }, error: null });
  service.getRideAdminOverview.mockResolvedValue({ data: { is_super_admin: true, flags: { bookings_enabled: false }, metrics: {}, regions: [], phone_pending: [] }, error: null });
  service.setRideFeatureFlag.mockResolvedValue({ data: {}, error: null });
  service.getRideCleanup.mockResolvedValue({ data: { enabled: false, jobs: [], runs: [] }, error: null });
  render(<MemoryRouter><RideSettingsPanel /><AskHost /></MemoryRouter>);
  const toggle = await screen.findByRole('switch', { name: 'Seat bookings' });
  fireEvent.click(toggle);
  await answer('', 'Back');
  expect(service.setRideFeatureFlag).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  await answer('Approved by the owner', 'Turn on');
  await waitFor(() => expect(service.setRideFeatureFlag).toHaveBeenCalledWith('bookings_enabled', true, 'Approved by the owner'));
  render(<RideGeoPanel />);
  expect(await screen.findByRole('meter', { name: 'Internal usage today' })).toHaveAttribute('aria-valuenow', '2200');
  expect(screen.getByRole('meter', { name: 'Road routes, calls this month' })).toHaveAttribute('aria-valuenow', '340');
  expect(screen.getByRole('meter', { name: 'Address search, calls this month' })).toHaveAttribute('aria-valuenow', '0');
  expect(screen.getByText('Close to the limit')).toBeInTheDocument();
  expect(screen.getByText(/Address search stops at the limit/)).toBeInTheDocument();
});

it('a reviewer decides a dispute with a result and a note, and both people are told', async () => {
  service.getRideAdminReports.mockResolvedValue({ data: [{ id: 's1', report_reference: 'RS-9', category: 'dispute', details: 'I was there on time', status: 'OPEN', booking_reference: 'RB-1', booking_status: 'NO_SHOW', reporter: 'A', reported: 'B', reported_id: 'u2', created_at: '2027-01-10T04:30:00Z' }], error: null });
  service.resolveRideDispute.mockResolvedValue({ data: {}, error: null });
  render(<><RideReportsPanel /><AskHost /></>);
  fireEvent.click(await screen.findByRole('button', { name: 'Decide' }));
  expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Passenger did not come' })).not.toBeInTheDocument(); // it is already that
  fireEvent.change(screen.getByLabelText('Right result'), { target: { value: 'COMPLETED' } });
  fireEvent.change(screen.getByLabelText(/How did you find out/), { target: { value: 'Both confirmed on the phone' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));
  await waitFor(() => expect(service.resolveRideDispute).toHaveBeenCalledWith('s1', 'COMPLETED', 'Both confirmed on the phone'));
});

it('turns database errors into plain sentences', () => {
  expect(readableRideError('SEATS_UNAVAILABLE: Not enough seats are left')).toBe('Not enough seats are left');
  expect(readableRideError('FORBIDDEN')).toBe('This action is not allowed.');
  expect(readableRideError('permission denied for table rides')).toBe('Something went wrong. Please try again.');
  expect(readableRideError(undefined)).toBeNull();
});

it('repeats at the same Indian time and skips weekends when asked', () => {
  // Friday 1 Jan 2027, 01:00 IST (still Thursday in UTC).
  const dates = repeatDates('2026-12-31T19:30:00Z', 'weekdays');
  expect(dates[0]).toBe('2027-01-03T19:30:00.000Z');
  expect(dates).toHaveLength(5);
  expect(repeatDates('2026-12-31T19:30:00Z', 'weekly')).toHaveLength(4);
});

it('explains a match with real numbers only', () => {
  expect(explainMatch({ pickup_walk_meters: 320, drop_walk_meters: 1400, time_gap_minutes: 20 })).toBe('The route passes 300 m from your pickup and 1.4 km from your drop, and leaves 20 min from your chosen time.');
  expect(explainMatch({ pickup_walk_meters: 300 })).toBe('');
  expect(luggageCode('Cabin Bag')).toBe('medium');
  expect(meetingAdvice({ pickup_walk_meters: 800, drop_walk_meters: 100, max_detour_meters: 1000 })).toMatch(/they can come to you/);
  expect(meetingAdvice({ pickup_walk_meters: 4000, drop_walk_meters: 100, max_detour_meters: 1000 })).toMatch(/Agree on a meeting point/);
  expect(meetingAdvice({ pickup_walk_meters: 50, drop_walk_meters: 100, max_detour_meters: 0 })).toBe('');
});

it('a driver finds passengers, moves an unbooked ride in Indian time and cancels a series', async () => {
  const ok = { data: [], error: null };
  service.getMyRideBookings.mockResolvedValue(ok);
  service.getRideUpdates.mockResolvedValue(ok);
  rideService.getMyRides.mockResolvedValue({ data: [{ id: 'r1', series_id: 'r1', status: 'PUBLISHED', pickup_name: 'A', destination_name: 'B', departure_at: '2027-01-10T04:30:00Z', ride_reference: 'RM-1', reserved_seats: 0, seats_offered: 2 }], error: null });
  rideService.getRequestsForRide.mockResolvedValue({ data: [{ request_id: 'q1', seats: 1, wanted_at: '2027-01-10T05:00:00Z', trip_km: 120, pickup_walk_meters: 0, drop_walk_meters: 1500, passenger: { name: 'Chitra' }, invited: false }], error: null });
  rideService.inviteRideRequest.mockResolvedValue({ data: {}, error: null });
  rideService.changeRideTime.mockResolvedValue({ data: {}, error: null });
  rideService.cancelRideSeries.mockResolvedValue({ data: { cancelled: 3 }, error: null });
  render(<MemoryRouter initialEntries={['/?tab=offered']}><RideMateMyRidesPage /><AskHost /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Find passengers' }));
  expect(await screen.findByText(/Gets in on your route, gets off about 1.5 km from your route/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Invite' }));
  await waitFor(() => expect(rideService.inviteRideRequest).toHaveBeenCalledWith('r1', 'q1'));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Change time' }));
  const input = await screen.findByLabelText('New time (IST)');
  expect(input.value).toBe('2027-01-10T10:00');
  fireEvent.change(input, { target: { value: '2027-01-10T11:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(rideService.changeRideTime).toHaveBeenCalledWith('r1', '2027-01-10T06:00:00.000Z'));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel all repeats' }));
  await answer('Vehicle sold', 'Cancel all rides');
  await waitFor(() => expect(rideService.cancelRideSeries).toHaveBeenCalledWith('r1', 'Vehicle sold'));
});

it('reviewers hide a review only with a reason', async () => {
  service.getRideAdminReviews.mockResolvedValue({ data: [{ id: 'v1', rating: 1, comment: 'Rude words', is_hidden: false, reviewer: 'A', reviewee: 'B', booking_reference: 'RB-1', created_at: '2027-01-10T04:30:00Z' }], error: null });
  service.setRideReviewHidden.mockResolvedValue({ data: {}, error: null });
  render(<><RideReviewsPanel /><AskHost /></>);
  fireEvent.click(await screen.findByRole('button', { name: 'Hide' }));
  await answer('', 'Back');
  expect(service.setRideReviewHidden).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
  await answer('Abusive language', 'Hide review');
  await waitFor(() => expect(service.setRideReviewHidden).toHaveBeenCalledWith('v1', true, 'Abusive language'));
});
