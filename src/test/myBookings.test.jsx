import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MyBookingsPage from '../pages/customer/MyBookingsPage';

const mockListMyBookings = vi.fn();

vi.mock('../hooks/useDocumentTitle', () => ({
  useDocumentTitle: () => {},
}));

vi.mock('../services/bookingService', () => ({
  listMyBookings: (...args) => mockListMyBookings(...args),
}));

describe('Phase 15B MyBookingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders category tabs, itinerary cards, and filters by category', async () => {
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    mockListMyBookings.mockResolvedValue({
      data: [
        {
          id: 'b1',
          reference: 'YS-2026-101',
          travelType: 'Train',
          bookingType: 'tatkal',
          source: 'Vijayawada',
          destination: 'Hyderabad',
          journeyDate: futureDate,
          status: 'confirmed',
        },
        {
          id: 'b2',
          reference: 'YS-2026-102',
          travelType: 'Flight',
          source: 'HYD',
          destination: 'DEL',
          journeyDate: futureDate,
          status: 'quotation_sent',
        },
        {
          id: 'b3',
          reference: 'YS-2026-103',
          travelType: 'Bus',
          source: 'Guntur',
          destination: 'Bangalore',
          journeyDate: futureDate,
          status: 'refund_processing',
        },
      ],
      total: 3,
      error: null,
    });

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('YS-2026-101')).toBeInTheDocument();
    });

    expect(screen.getByRole('tab', { name: /All Bookings/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Upcoming/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Action Required/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Refunds/i })).toBeInTheDocument();
    expect(screen.getByText('View Quotation')).toBeInTheDocument();
    expect(screen.getByText('Download Ticket')).toBeInTheDocument();

    // Switch to Action Required tab
    fireEvent.click(screen.getByRole('tab', { name: /Action Required/i }));
    expect(screen.getByText('YS-2026-102')).toBeInTheDocument();
    expect(screen.queryByText('YS-2026-101')).not.toBeInTheDocument();
  });

  it('renders error state with retry when API fails', async () => {
    mockListMyBookings.mockResolvedValue({
      data: [],
      total: 0,
      error: 'Failed to load bookings',
    });

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Failed to load bookings')).toBeInTheDocument();
    });
  });
});
