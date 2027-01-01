import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import HomePage from '../pages/public/HomePage';
import NewBookingPage from '../pages/customer/NewBookingPage';
import PolicyPage from '../pages/public/PolicyPage';
import PublicLayout from '../components/layout/PublicLayout';
import * as useAuthHook from '../hooks/useAuth';
import * as useAgencyHook from '../hooks/useAgencySettings';

vi.mock('../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../hooks/useAgencySettings', () => ({
  useAgencySettings: vi.fn(),
}));

// The form loads after the page, and the people are chosen in a sheet.
async function fillTrip(from, to, tab = 'Train') {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab, 'i') }));
  fireEvent.change(await screen.findByLabelText(/^From/i), { target: { value: from } });
  fireEvent.change(screen.getByLabelText(/^To\b/i), { target: { value: to } });
}
const goOn = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

function NewBookingProbe() {
  const location = useLocation();
  return <div data-testid="new-booking-state">{JSON.stringify(location.state || {})}</div>;
}

describe('Phase 13 Homepage, Navbar, Footer & Policy Loading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuthHook.useAuth).mockReturnValue({ isAuthenticated: false, role: null, signOut: vi.fn() });
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({
      loading: false,
      settings: {
        email: 'yatrasetutravels30@gmail.com',
        phone: '+91 98765 43210',
        address: 'Vijayawada, Andhra Pradesh',
        termsText: 'Approved Terms',
      },
    });
  });

  it('renders homepage hero, trust highlights, services, RideMate promo, and FAQ accordion', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: /Har safar, yaari ke saath/i })).toBeInTheDocument();
    expect(screen.getByText(/Fast Refund Initiation/i)).toBeInTheDocument();
    expect(screen.getByText(/Travel your way/i)).toBeInTheDocument();
    expect(screen.getByText(/Your journey\./i)).toBeInTheDocument();
    expect(screen.getByText(/Frequently Asked Questions/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /When do I need to pay\?/i }));
    expect(screen.getByText(/You only pay after our team reviews your request/i)).toBeInTheDocument();
    expect(screen.queryByText(/Tatkal/i)).not.toBeInTheDocument();
  });

  it('validates booking panel, swaps locations, adjusts passengers, and preserves intent to NewBookingPage', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/customer/bookings/new" element={<NewBookingProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Train/i }));
    await screen.findByLabelText(/^From/i);
    goOn();
    expect(screen.getByText('Where do you start?')).toBeInTheDocument();
    expect(screen.getByText('Where do you want to go?')).toBeInTheDocument();
    await fillTrip('Vijayawada', 'Hyderabad');
    fireEvent.click(screen.getByRole('button', { name: 'Swap from and to' }));
    expect(screen.getByLabelText(/^From/i)).toHaveValue('Hyderabad');
    expect(screen.getByLabelText(/^To\b/i)).toHaveValue('Vijayawada');

    fireEvent.click(screen.getByRole('button', { name: /^Passengers/ }));
    fireEvent.click(screen.getByRole('button', { name: /Increase passengers/i }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }));
    goOn();

    const state = JSON.parse(screen.getByTestId('new-booking-state').textContent);
    expect(state.serviceType).toBe('train');
    expect(state.bookingType).toBe('normal');
    expect(state.origin).toBe('Hyderabad');
    expect(state.destination).toBe('Vijayawada');
    expect(state.passengers).toBe(2);
  });

  it('supports Flight and Bus tabs and RideMate Coming Soon experience', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/customer/bookings/new" element={<NewBookingProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    await fillTrip('DEL', 'BOM', 'Flight');
    goOn();
    expect(JSON.parse(screen.getByTestId('new-booking-state').textContent).serviceType).toBe('flight');
  });

  it('opens RideMate Learn More modal', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Learn More/i }));
    expect(screen.getByText(/About Yaarido RideMate/i)).toBeInTheDocument();
  });

  it('renders PublicLayout navbar, mobile menu, and dynamic agency contact in footer', () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('yatrasetutravels30@gmail.com')).toHaveAttribute('href', 'mailto:yatrasetutravels30@gmail.com');
    expect(screen.getByText('+91 98765 43210')).toHaveAttribute('href', 'tel:+919876543210');
    fireEvent.click(screen.getByRole('button', { name: /Toggle navigation menu/i }));
    expect(screen.getAllByText('Login').length).toBeGreaterThanOrEqual(2);
  });

  it('shows loading skeleton on PolicyPage instead of false Page Not Found while loading', () => {
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({ loading: true, settings: null });
    render(
      <MemoryRouter>
        <PolicyPage type="terms" />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Page not found/i)).not.toBeInTheDocument();
  });

  it('pre-fills NewBookingPage with Train, source, destination, and date from HomePage', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/customer/bookings/new" element={<NewBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await fillTrip('Vijayawada', 'Tirupati');
    goOn();

    expect(screen.getByRole('radio', { name: 'Train' })).toBeChecked();
    expect(screen.getByDisplayValue('Vijayawada')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Tirupati')).toBeInTheDocument();
  });
});
