import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import HomePage from '../pages/public/HomePage';
import NewBookingPage from '../pages/customer/NewBookingPage';
import { getTodayIST, isPastDateIST } from '../utils/istDate';
import * as useAgencyHook from '../hooks/useAgencySettings';

vi.mock('../hooks/useAgencySettings', () => ({
  useAgencySettings: vi.fn(),
}));

// The last part of the home page asks whether the visitor has an account.
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, role: null, signOut: () => {} }) }));

describe('Phase 13D.2 Stabilization Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({
      loading: false,
      error: null,
      retry: vi.fn(),
      settings: { tatkalMaxPassengers: 4 },
    });
  });

  it('transfers a train request and 3 independent passengers from HomePage to NewBookingPage', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/customer/bookings/new" element={<NewBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Train/i }));
    fireEvent.change(await screen.findByLabelText(/^From/i), { target: { value: 'Vijayawada' } });
    fireEvent.change(screen.getByLabelText(/^To\b/i), { target: { value: 'Hyderabad' } });
    fireEvent.click(screen.getByRole('button', { name: /^Passengers/ }));
    fireEvent.click(screen.getByRole('button', { name: /Increase passengers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Increase passengers/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByRole('radio', { name: 'Train' })).toBeChecked();
    expect(screen.queryByText(/Tatkal/i)).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: /^Journey date/ })).not.toHaveTextContent('Choose a date'); // the day from the home page
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText(/Train number or name/i), { target: { value: '12727' } });
    fireEvent.click(screen.getByRole('radio', { name: /^3A/ }));
    fireEvent.change(screen.getByLabelText(/Boarding station/i), { target: { value: 'BZA' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to passengers/i }));
    expect(screen.getByText(/Passenger 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Passenger 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Passenger 3/i)).toBeInTheDocument();
  });

  it('opens a normal train request when an old link still asks for Tatkal', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/customer/bookings/new', state: { serviceType: 'train', bookingType: 'tatkal' } }]}>
        <Routes>
          <Route path="/customer/bookings/new" element={<NewBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('radio', { name: 'Train' })).toBeChecked();
    expect(screen.queryByText(/Tatkal/i)).not.toBeInTheDocument();
  });

  it('computes correct IST calendar date between midnight and 05:30 AM IST', () => {
    // 2026-12-29T18:31:00Z is 2026-12-30 00:01:00 IST
    const istMidnightPlus1 = new Date('2026-12-29T18:31:00Z');
    expect(getTodayIST(istMidnightPlus1)).toBe('2026-12-30');
    expect(isPastDateIST('2026-12-29', istMidnightPlus1)).toBe(true);
    expect(isPastDateIST('2026-12-30', istMidnightPlus1)).toBe(false);

    // 2026-12-29T23:59:00Z is 2026-12-30 05:29:00 IST
    const ist0529 = new Date('2026-12-29T23:59:00Z');
    expect(getTodayIST(ist0529)).toBe('2026-12-30');
  });
});
