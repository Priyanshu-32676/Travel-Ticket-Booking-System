import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import ServicesPage from '../pages/public/ServicesPage';
import ContactPage from '../pages/public/ContactPage';
import PolicyPage from '../pages/public/PolicyPage';
import * as useAgencyHook from '../hooks/useAgencySettings';

vi.mock('../hooks/useAgencySettings', () => ({
  useAgencySettings: vi.fn(),
}));

function BookingProbe() {
  const location = useLocation();
  return <div data-testid="booking-probe">{JSON.stringify(location.state || {})}</div>;
}

describe('Phase 13C Public Pages (Services, Contact, Policy)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({
      loading: false,
      error: null,
      retry: vi.fn(),
      settings: {
        agencyName: 'Yaarido',
        email: 'yatrasetutravels30@gmail.com',
        phone: '+91 98765 43210',
        address: 'Vijayawada, Andhra Pradesh',
        termsText: 'Terms body text',
        privacyText: 'Privacy body text',
        refundText: 'Refund body text',
      },
    });
  });

  it('renders ServicesPage sections and navigates with correct serviceType and bookingType', () => {
    render(
      <MemoryRouter initialEntries={['/services']}>
        <Routes>
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/customer/bookings/new" element={<BookingProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Travel services for\s*every journey\./i);
    expect(screen.getByRole('heading', { name: /Train Ticket Booking/i })).toBeInTheDocument();
    expect(screen.queryByText(/Tatkal/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Flight Ticket Booking/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Bus Ticket Booking/i })).toBeInTheDocument();
    expect(screen.getByText(/Your journey\./i)).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: /Request Booking/i });
    fireEvent.click(buttons[0]); // Train Ticket Booking
    const state = JSON.parse(screen.getByTestId('booking-probe').textContent);
    expect(state.serviceType).toBe('train');
    expect(state.bookingType).toBe('normal');
  });

  it('renders ContactPage with dynamic tel:, mailto:, and address', () => {
    render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/How can we\s*help you\?/i);
    expect(screen.getByText('yatrasetutravels30@gmail.com').closest('a')).toHaveAttribute('href', 'mailto:yatrasetutravels30@gmail.com');
    expect(screen.getByText('+91 98765 43210').closest('a')).toHaveAttribute('href', 'tel:+919876543210');
    expect(screen.getByText('Vijayawada, Andhra Pradesh')).toBeInTheDocument();
  });

  it('renders PolicyPage with breadcrumb, related policy links, and approved content', () => {
    render(
      <MemoryRouter>
        <PolicyPage type="refund" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('navigation', { name: /Breadcrumb/i })).toBeInTheDocument();
    expect(screen.getByText('Refund body text')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Contact Customer Support/i })).toHaveAttribute('href', '/contact');
  });

  it('shows the draft text, marked as a draft, while the owner has not saved a final one', () => {
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({
      loading: false,
      error: null,
      retry: vi.fn(),
      settings: { termsText: '' },
    });
    render(
      <MemoryRouter>
        <PolicyPage type="terms" />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Draft, waiting for review by a qualified Indian lawyer/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/yatrasetu/i);
    expect(screen.getByRole('heading', { name: /Request, quotation, ticket/ })).toBeInTheDocument();
    expect(screen.getByText(/We are not Indian Railways or IRCTC/)).toBeInTheDocument();
    expect(screen.queryByText(/Page not found/i)).not.toBeInTheDocument();
  });

  it('shows error state with Retry on PolicyPage when settings fail to load', () => {
    const retry = vi.fn();
    vi.mocked(useAgencyHook.useAgencySettings).mockReturnValue({
      loading: false,
      error: 'Network error',
      retry,
      settings: null,
    });
    render(
      <MemoryRouter>
        <PolicyPage type="privacy" />
      </MemoryRouter>,
    );
    expect(screen.getByText('Network error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('renders Go to My Trips shortcut on ContactPage', () => {
    render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Go to My Trips/i })).toHaveAttribute('href', '/customer/bookings');
  });

  it('renders hero images and scroll buttons on Services, Contact, and Policy pages', () => {
    const { unmount } = render(
      <MemoryRouter>
        <ServicesPage />
      </MemoryRouter>,
    );
    expect(screen.getByAltText(/Yaarido train, flight, bus and luggage illustration/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Explore Services/i })).toBeInTheDocument();
    unmount();

    const { unmount: unmountContact } = render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>,
    );
    expect(screen.getByAltText(/Yaarido customer support representative/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Contact Support/i })).toBeInTheDocument();
    unmountContact();

    render(
      <MemoryRouter>
        <PolicyPage type="terms" />
      </MemoryRouter>,
    );
    expect(screen.getByAltText(/Yaarido legal and policy verification illustration/i)).toBeInTheDocument();
  });
});
