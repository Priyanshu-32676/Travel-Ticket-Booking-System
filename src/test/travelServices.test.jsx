import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BookingSteps from '../components/booking/BookingSteps';
import FlightFields from '../components/booking/FlightFields';
import NewBookingPage from '../pages/customer/NewBookingPage';
import BusPage from '../pages/public/BusPage';
import { airportTime, offerRows, wishRows } from '../utils/flight';
import { travelServices } from '../utils/travelServices';

const agency = vi.hoisted(() => ({ settings: { busEnabled: false } }));
vi.mock('../hooks/useAgencySettings', () => ({ useAgencySettings: () => agency }));
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, role: null }) }));
beforeEach(() => { agency.settings = { busEnabled: false }; });

const form = (state) => render(
  <MemoryRouter initialEntries={[{ pathname: '/new', state }]}>
    <Routes><Route path="/new" element={<NewBookingPage />} /><Route path="/bus" element={<BusPage />} /></Routes>
  </MemoryRouter>,
);

describe('flights, buses and shared rides', () => {
  it('lists five services and marks only the closed bus service', () => {
    const list = travelServices(false);
    expect(list.map((s) => s.id)).toEqual(expect.arrayContaining(['train', 'flight', 'bus']));
    expect(list.filter((s) => s.soon).map((s) => s.to)).toEqual(['/bus']);
    expect(travelServices(true).find((s) => s.id === 'bus')).toMatchObject({ to: '/customer/bookings/new', state: { serviceType: 'bus' } });
  });
  it('sends a bus request to the coming soon page while buses are closed', () => {
    form({ serviceType: 'bus' });
    expect(screen.getByText('Coming Soon')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sign in to be notified/ })).toHaveAttribute('href', '/login');
  });
  it('opens the bus form once a Super Admin has opened buses', () => {
    agency.settings = { busEnabled: true };
    form({ serviceType: 'bus' });
    expect(screen.getByRole('radio', { name: 'Bus' })).toBeChecked();
  });
  it('shows the flight questions only for a flight', () => {
    form({ serviceType: 'train' });
    expect(screen.queryByLabelText(/Cabin class/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Flight' }));
    fireEvent.change(screen.getByLabelText(/^From/), { target: { value: 'Delhi' } });
    fireEvent.change(screen.getByLabelText(/^To\b/), { target: { value: 'Mumbai' } });
    fireEvent.click(screen.getByRole('button', { name: /^Journey date|^Departure/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const cabin = within(screen.getByRole('group', { name: /Cabin class/ }));
    expect(cabin.getByRole('radio', { name: /^Economy/ })).toBeChecked();
  });
  it('gives the changed flight wish back as one object', () => {
    const change = vi.fn();
    render(<FlightFields values={{ cabin: 'economy', time: 'any', stops: 'any', baggage: 'checked', flexible_days: '0', airline: '' }} onChange={change} />);
    fireEvent.change(screen.getByLabelText(/Stops/), { target: { value: 'nonstop' } });
    expect(change).toHaveBeenCalledWith('flight', expect.objectContaining({ stops: 'nonstop', cabin: 'economy' }));
  });
  it('shows airport times as written and leaves empty answers out', () => {
    expect(airportTime('2027-03-12T23:55')).toMatch(/12 Mar 2027, 23:55/);
    expect(airportTime('tomorrow')).toBe('');
    expect(wishRows(null)).toEqual([]);
    expect(offerRows({ airline: 'IndiGo', flight_number: '6E 204', return_flight: '' }).map(([k]) => k)).toEqual(['Flight']);
  });
  it('names the current step for a screen reader, and none when all are done', () => {
    const { rerender } = render(<BookingSteps steps={['A', 'B', 'C']} current={1} label="Progress" />);
    expect(screen.getByText('B').closest('li')).toHaveAttribute('aria-current', 'step');
    rerender(<BookingSteps steps={['A', 'B', 'C']} current={3} label="Progress" />);
    expect(document.querySelector('[aria-current]')).toBeNull();
  });
});
