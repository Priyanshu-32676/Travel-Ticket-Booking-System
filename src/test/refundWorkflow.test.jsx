import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgencyContext } from '../context/AgencyContext';
import AdminBookingDetailPage from '../pages/admin/AdminBookingDetailPage';
import BookingDetailsPage from '../pages/customer/BookingDetailsPage';
import * as adminService from '../services/adminService';
import * as bookingService from '../services/bookingService';
import * as refundService from '../services/refundService';
import { refundCaseAction } from '../services/refundCaseService';

vi.mock('../services/refundCaseService', () => ({ refundCaseAction: vi.fn() }));

vi.mock('../services/bookingService', () => ({
  CANCELLABLE_BOOKING_STATUSES: ['request_submitted', 'under_review'],
  getMyBookingDetails: vi.fn(),
  cancelBooking: vi.fn(),
}));

vi.mock('../services/adminService', () => ({
  getAdminBookingDetail: vi.fn(),
  startBookingReview: vi.fn(),
  startBookingProcessing: vi.fn(),
  confirmBooking: vi.fn(),
  cancelAdminBooking: vi.fn(),
}));

vi.mock('../services/refundService', () => ({
  initiateRefund: vi.fn(),
  submitRefundUpi: vi.fn(),
  lockRefundDestination: vi.fn(),
  uploadRefundProof: vi.fn(),
  completeRefund: vi.fn(),
  getRefundProofSignedUrl: vi.fn(),
}));

vi.mock('../services/paymentService', () => ({
  acceptQuotation: vi.fn(),
  rejectQuotation: vi.fn(),
}));

vi.mock('../services/ticketService', () => ({
  getConfirmedTicketSignedUrl: vi.fn(),
}));

vi.mock('../components/booking/BookingFeedbackCard', () => ({
  default: () => null,
}));

const agencyValue = {
  settings: { phone: '+91 9876543210', email: 'help@yatrasetu.example' },
  loading: false,
  error: null,
  retry: () => {},
};

describe('Refund workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.open = true;
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.open = false;
      };
    }
  });

  it('shows refund progress and lets customers select the original method for legacy refunds', async () => {
    bookingService.getMyBookingDetails.mockResolvedValue({
      data: {
        id: 'bk-1',
        reference: 'TRV-2026-0100',
        travelType: 'Train',
        bookingType: 'tatkal',
        trainClass: '3A',
        source: 'Secunderabad',
        destination: 'New Delhi',
        journeyDate: '2026-12-30',
        status: 'refund_processing',
        passengers: [],
        history: [],
        refund: {
          id: 'rf-1',
          bookingId: 'bk-1',
          reason: 'Quota exhausted',
          amountDue: 1850,
          currency: 'INR',
          refundUpiId: '',
          lockedAt: '',
          proofPath: '',
        },
      },
      error: null,
    });
    refundService.submitRefundUpi.mockResolvedValue({ data: {}, error: null });

    render(
      <MemoryRouter initialEntries={['/customer/bookings/bk-1']}>
        <AgencyContext.Provider value={agencyValue}>
          <Routes>
            <Route
              path="/customer/bookings/:id"
              element={<BookingDetailsPage />}
            />
          </Routes>
        </AgencyContext.Provider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText('Ticket not available. Refund is processing')
    ).toBeInTheDocument();
    expect(screen.getByText('Quota exhausted')).toBeInTheDocument();
    expect(screen.getByText('Payment verified')).toBeInTheDocument();
    expect(screen.getByText('Refunded')).toBeInTheDocument();

    expect(screen.queryByLabelText('Your UPI ID for refund')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use original payment method' }));

    await waitFor(() =>
      expect(refundService.submitRefundUpi).toHaveBeenCalledWith(
        'bk-1',
        null
      )
    );
  });

  it('shows completed refund UTR, date, amount, and proof download on customer BookingDetailsPage', async () => {
    bookingService.getMyBookingDetails.mockResolvedValue({
      data: {
        id: 'bk-2',
        reference: 'TRV-2026-0101',
        travelType: 'Flight',
        source: 'Hyderabad',
        destination: 'Mumbai',
        journeyDate: '2026-12-30',
        status: 'refunded',
        passengers: [],
        history: [],
        refund: {
          id: 'rf-2',
          bookingId: 'bk-2',
          reason: 'Flight cancelled',
          amountDue: 4200,
          currency: 'INR',
          refundAmount: 4200,
          refundUtr: 'REFUTR123456',
          refundDate: '2026-12-28',
          proofPath: 'rf-2/proof.png',
        },
      },
      error: null,
    });
    refundService.getRefundProofSignedUrl.mockResolvedValue({
      url: 'https://example.com/signed-proof',
      error: null,
    });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <MemoryRouter initialEntries={['/customer/bookings/bk-2']}>
        <AgencyContext.Provider value={agencyValue}>
          <Routes>
            <Route
              path="/customer/bookings/:id"
              element={<BookingDetailsPage />}
            />
          </Routes>
        </AgencyContext.Provider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Refund completed')).toBeInTheDocument();
    expect(screen.getByText('REFUTR123456')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Download refund proof' })
    );
    await waitFor(() =>
      expect(refundService.getRefundProofSignedUrl).toHaveBeenCalledWith('rf-2')
    );
    openSpy.mockRestore();
  });

  it('allows admin to initiate refund via Ticket not available button with mandatory reason', async () => {
    adminService.getAdminBookingDetail.mockResolvedValue({
      data: {
        id: 'bk-3',
        reference: 'TRV-2026-0102',
        travelType: 'Train',
        bookingType: 'tatkal',
        trainClass: '3A',
        source: 'Secunderabad',
        destination: 'New Delhi',
        journeyDate: '2026-12-30',
        status: 'payment_verified',
        customerName: 'Asha',
        customerPhone: '+91 9876543210',
        passengers: [],
        quotations: [],
        payments: [],
        tickets: [],
        history: [],
        refund: null,
      },
      error: null,
    });
    refundCaseAction.mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={['/admin/bookings/bk-3']}>
        <Routes>
          <Route
            path="/admin/bookings/:id"
            element={<AdminBookingDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Ticket not available' })
    );
    fireEvent.change(
      screen.getByLabelText(/Reason ticket is not available/),
      { target: { value: 'No Tatkal seats available' } }
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Request refund review' })
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Request review' })
    );

    await waitFor(() =>
      expect(refundCaseAction).toHaveBeenCalledWith('admin_request', {
        booking_id: 'bk-3', reason: 'booking_failed', detail: 'No Tatkal seats available'
      })
    );
  });
});
