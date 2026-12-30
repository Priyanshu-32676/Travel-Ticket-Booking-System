import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CustomerDashboardPage from '../pages/customer/CustomerDashboardPage';

const mockGetDashboard = vi.fn();

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'priya@example.com', user_metadata: { full_name: 'Priya Sharma' } },
  }),
}));

vi.mock('../hooks/useDocumentTitle', () => ({
  useDocumentTitle: () => {},
}));

vi.mock('../services/bookingService', () => ({
  getCustomerDashboardData: (...args) => mockGetDashboard(...args),
}));

vi.mock('../components/announcements/CustomerAnnouncement', () => ({
  default: () => <div data-testid="customer-announcement">Active Announcement</div>,
}));

describe('Phase 15A CustomerDashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders personalized greeting, shortcuts, summary cards, action required, and upcoming journeys', async () => {
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    mockGetDashboard.mockResolvedValue({
      data: {
        totalBookings: 3,
        pendingBookings: 1,
        confirmedBookings: 1,
        pendingPayments: 1,
        unreadNotifications: 2,
        recentBookings: [
          {
            id: 'b1',
            reference: 'YS-2026-001',
            travelType: 'Train',
            source: 'Vijayawada',
            destination: 'New Delhi',
            journeyDate: futureDate,
            status: 'quotation_sent',
          },
          {
            id: 'b2',
            reference: 'YS-2026-002',
            travelType: 'Flight',
            source: 'HYD',
            destination: 'BOM',
            journeyDate: futureDate,
            status: 'confirmed',
          },
        ],
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Priya Sharma/i)).toBeInTheDocument();
    });

    expect(screen.getByText('Ready for your next journey?')).toBeInTheDocument();
    expect(screen.getByTestId('customer-announcement')).toBeInTheDocument();
    expect(screen.getByText('Train Booking')).toBeInTheDocument();
    expect(screen.getByText('Tatkal Booking')).toBeInTheDocument();
    expect(screen.getByText('Flight Booking')).toBeInTheDocument();
    expect(screen.getByText('Bus Booking')).toBeInTheDocument();
    expect(screen.getByText('Total Bookings')).toBeInTheDocument();
    expect(screen.getAllByText('Upcoming Journeys').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Pending Actions')).toBeInTheDocument();
    expect(screen.getByText('Confirmed Tickets')).toBeInTheDocument();
    expect(screen.getAllByText('View Quotation').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Download Ticket')).toBeInTheDocument();
  });

  it('excludes refund_processing, payment_pending, and past journeys from Upcoming Journeys', async () => {
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const pastDate = '2020-01-01';
    mockGetDashboard.mockResolvedValue({
      data: {
        totalBookings: 4,
        pendingBookings: 2,
        confirmedBookings: 1,
        pendingPayments: 1,
        unreadNotifications: 0,
        recentBookings: [
          {
            id: 'b-ref',
            reference: 'YS-REF-1',
            travelType: 'Train',
            source: 'A',
            destination: 'B',
            journeyDate: futureDate,
            status: 'refund_processing',
          },
          {
            id: 'b-pay',
            reference: 'YS-PAY-1',
            travelType: 'Train',
            source: 'C',
            destination: 'D',
            journeyDate: futureDate,
            status: 'payment_pending',
          },
          {
            id: 'b-past',
            reference: 'YS-PAST-1',
            travelType: 'Flight',
            source: 'E',
            destination: 'F',
            journeyDate: pastDate,
            status: 'confirmed',
          },
        ],
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Recent Updates')).toBeInTheDocument();
    });

    // Upcoming Journeys section should be hidden when 0 confirmed upcoming journeys exist
    expect(screen.queryByRole('heading', { name: 'Upcoming Journeys' })).not.toBeInTheDocument();
    expect(screen.getByText('Refund Processing')).toBeInTheDocument();
    expect(screen.getByText('Pay Now')).toBeInTheDocument();
  });

  it('renders empty state when customer has no bookings', async () => {
    mockGetDashboard.mockResolvedValue({
      data: {
        totalBookings: 0,
        pendingBookings: 0,
        confirmedBookings: 0,
        pendingPayments: 0,
        unreadNotifications: 0,
        recentBookings: [],
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No bookings yet')).toBeInTheDocument();
    });
  });

  it('renders error state with retry when API fails', async () => {
    mockGetDashboard.mockResolvedValue({
      data: null,
      error: 'Unable to load dashboard',
    });

    render(
      <MemoryRouter>
        <CustomerDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Unable to load dashboard')).toBeInTheDocument();
    });
  });
});
