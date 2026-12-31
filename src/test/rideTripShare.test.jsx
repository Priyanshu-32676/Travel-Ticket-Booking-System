import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { tickAll } from './tickAll';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RideRequestCard from '../components/ridemate/RideRequestCard';
import RideTripShare from '../components/ridemate/RideTripShare';
import { AskHost } from '../components/ridemate/ui';
import SharedTripPage from '../pages/public/SharedTripPage';
import * as service from '../services/rideBookingService';
import * as rides from '../services/rideService';

vi.mock('../services/rideBookingService', async (original) => ({ ...(await original()), createTripShare: vi.fn(), getTripShares: vi.fn(), revokeTripShare: vi.fn(), getSharedTrip: vi.fn() }));
vi.mock('../services/rideService', async (original) => ({ ...(await original()), acceptRideInvite: vi.fn() }));
vi.mock('../components/ridemate/RideMap', () => ({ default: ({ vehicles }) => <div data-testid="map">{vehicles[0].stale ? 'old position' : 'live position'}</div> }));

const TOKEN = 'a1'.repeat(32);
const trip = (o) => ({ traveller: 'Meera', is_driver: false, status: 'IN_PROGRESS', expires_at: '2027-01-10T09:00:00Z', driver: 'Arjun', from: 'Gate 1', to: 'Station', departure_at: '2027-01-10T04:30:00Z', estimated_arrival_at: '2027-01-10T05:10:00Z', started_at: '2027-01-10T04:35:00Z', completed_at: null, vehicle: 'Silver Swift', vehicle_type: 'hatchback', registration: 'AP39GH7890', position: null, ...o });
const open = (hash) => render(<MemoryRouter initialEntries={[`/trip${hash}`]}><SharedTripPage /></MemoryRouter>);

beforeEach(() => vi.clearAllMocks());
afterEach(() => { document.head.querySelectorAll('meta[name=robots]').forEach((m) => m.remove()); });

it('shows a shared trip without an account, keeps it out of search engines and never calls an old position live', async () => {
  service.getSharedTrip.mockResolvedValue({ data: trip({ position: { lat: 16.4, lon: 80.6, accuracy_meters: 10, updated_at: new Date(Date.now() - 600000).toISOString() } }), error: null });
  open(`#${TOKEN}`);
  await screen.findByRole('heading', { name: /Meera.s trip/ });
  expect(service.getSharedTrip).toHaveBeenCalledWith(TOKEN);
  expect(screen.getByText('AP 39 GH 7890')).toBeInTheDocument();
  expect(await screen.findByTestId('map')).toHaveTextContent('old position');
  expect(screen.getByText(/^Not live/)).toBeInTheDocument();
  expect(document.querySelector('meta[name=robots]').content).toContain('noindex');
});

it('says plainly that an ended or broken link does not work', async () => {
  service.getSharedTrip.mockResolvedValue({ data: null, error: null });
  open(`#${TOKEN}`);
  await screen.findByRole('heading', { name: 'This trip link does not work' });
  service.getSharedTrip.mockClear();
  open('#not-a-token');
  expect(service.getSharedTrip).not.toHaveBeenCalled();
});

it('makes a link that keeps its secret behind the hash sign, and can stop it', async () => {
  service.getTripShares.mockResolvedValue({ data: [{ id: 's1', created_at: '2027-01-10T04:00:00Z', expires_at: '2027-01-10T09:00:00Z', open_count: 2 }], error: null });
  service.createTripShare.mockResolvedValue({ data: { id: 's2', token: TOKEN }, error: null });
  service.revokeTripShare.mockResolvedValue({ data: {}, error: null });
  render(<><RideTripShare booking={{ id: 'b1', role: 'passenger' }} /><AskHost /></>);
  expect(await screen.findByText(/Opened 2 times/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Make a trip link' }));
  expect(await screen.findByLabelText('Your new link')).toHaveValue(`${window.location.origin}/trip#${TOKEN}`);
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Stop link' }));
  await waitFor(() => expect(service.revokeTripShare).toHaveBeenCalledWith('s1'));
});

it('takes an offered seat with the same key on a second try', async () => {
  const q = { id: 'q1', status: 'OPEN', expires_at: new Date(Date.now() + 9e6).toISOString(), desired_departure_at: new Date(Date.now() + 9e6).toISOString(), required_seats: 1, pickup_name: 'Gate 1', destination_name: 'Station' };
  const offer = { request_id: 'q1', ride_id: 'r1', driver: { name: 'Arjun' }, departure_at: new Date(Date.now() + 9e6).toISOString(), pickup_name: 'A', destination_name: 'B', vehicle: 'Silver Swift', vehicle_type: 'hatchback', remaining_seats: 2, suggested_pickup: 'Bus stop', pickup_walk_meters: 350, note: 'By the tea stall' };
  rides.acceptRideInvite.mockResolvedValueOnce({ data: null, error: 'Network problem' }).mockResolvedValueOnce({ data: { booking_id: 'b9', status: 'CONFIRMED' }, error: null });
  render(<MemoryRouter><Routes><Route path="/" element={<><RideRequestCard request={q} invites={[offer]} onChange={() => {}} /><AskHost /></>} /><Route path="/customer/ridemate/bookings/:id" element={<p>Booking opened</p>} /></Routes></MemoryRouter>);
  expect(screen.getByText(/Bus stop, 400 m from yours|Bus stop, 350 m from yours|Bus stop, 300 m from yours/)).toBeInTheDocument();
  for (const last of [false, true]) {
    fireEvent.click(screen.getByRole('button', { name: 'Take this seat' }));
    const buttons = await screen.findAllByRole('button', { name: 'Take this seat' });
    tickAll(() => buttons.at(-1));
    fireEvent.click(buttons.at(-1));
    if (last) await screen.findByText('Booking opened');
    else await waitFor(() => expect(rides.acceptRideInvite).toHaveBeenCalledTimes(1));
    if (!last) await waitFor(() => expect(screen.getByRole('button', { name: 'Take this seat' })).toBeEnabled());
  }
  const [a, b] = rides.acceptRideInvite.mock.calls;
  expect(a[2]).toBe(b[2]);
});
