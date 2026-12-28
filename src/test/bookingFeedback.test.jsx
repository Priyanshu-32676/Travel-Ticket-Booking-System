import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BookingFeedbackCard from '../components/booking/BookingFeedbackCard';
import AdminFeedbackPage from '../pages/admin/AdminFeedbackPage';
import * as feedbackService from '../services/feedbackService';
import * as adminService from '../services/adminService';

vi.mock('../services/feedbackService', () => ({
  getBookingFeedback: vi.fn(),
  submitBookingFeedback: vi.fn(),
}));

vi.mock('../services/adminService', () => ({
  listAdminFeedback: vi.fn(),
}));

describe('BookingFeedbackCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stays hidden when not eligible, when check fails, or when feedback already exists', async () => {
    const { rerender, container } = render(
      <BookingFeedbackCard bookingId="bk-1" isEligible={false} />
    );
    expect(container).toBeEmptyDOMElement();
    expect(feedbackService.getBookingFeedback).not.toHaveBeenCalled();

    feedbackService.getBookingFeedback.mockResolvedValueOnce({
      data: null,
      error: 'Unable to connect',
    });
    rerender(<BookingFeedbackCard bookingId="bk-1" isEligible />);
    await waitFor(() =>
      expect(feedbackService.getBookingFeedback).toHaveBeenCalledWith('bk-1')
    );
    expect(
      screen.queryByText('How was your booking experience?')
    ).not.toBeInTheDocument();

    feedbackService.getBookingFeedback.mockResolvedValueOnce({
      data: { booking_id: 'bk-2', rating: 5, skipped: false },
      error: null,
    });
    rerender(<BookingFeedbackCard bookingId="bk-2" isEligible />);
    await waitFor(() =>
      expect(feedbackService.getBookingFeedback).toHaveBeenCalledWith('bk-2')
    );
    expect(
      screen.queryByText('How was your booking experience?')
    ).not.toBeInTheDocument();
  });

  it('shows when eligible with no existing feedback, enforces 500-char limit, and submits rating', async () => {
    feedbackService.getBookingFeedback.mockResolvedValue({
      data: null,
      error: null,
    });
    feedbackService.submitBookingFeedback.mockResolvedValue({
      data: { booking_id: 'bk-3', rating: 5, skipped: false },
      error: null,
      alreadySubmitted: false,
    });

    render(<BookingFeedbackCard bookingId="bk-3" isEligible />);

    expect(
      await screen.findByText('How was your booking experience?')
    ).toBeInTheDocument();

    // Submitting without rating shows validation error
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    expect(
      screen.getByText('Please select a rating before submitting.')
    ).toBeInTheDocument();
    expect(feedbackService.submitBookingFeedback).not.toHaveBeenCalled();

    // 500-char limit & counter
    const textarea = screen.getByLabelText('Comment (optional)');
    expect(textarea).toHaveAttribute('maxLength', '500');
    const longText = 'a'.repeat(550);
    fireEvent.change(textarea, { target: { value: longText } });
    expect(textarea.value).toHaveLength(500);
    expect(screen.getByText('500/500')).toBeInTheDocument();

    // Select rating 5 and submit
    fireEvent.click(screen.getByRole('button', { name: '5 - Very happy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));

    await waitFor(() =>
      expect(feedbackService.submitBookingFeedback).toHaveBeenCalledWith({
        bookingId: 'bk-3',
        rating: 5,
        comment: 'a'.repeat(500),
        skipped: false,
      })
    );

    expect(
      await screen.findByText('Thank you for your feedback')
    ).toBeInTheDocument();
  });

  it('keeps typed comment on error for retry and hides card if already submitted', async () => {
    feedbackService.getBookingFeedback.mockResolvedValue({
      data: null,
      error: null,
    });
    feedbackService.submitBookingFeedback
      .mockResolvedValueOnce({
        data: null,
        error: 'Network error',
        alreadySubmitted: false,
      })
      .mockResolvedValueOnce({
        data: null,
        error: 'Already submitted',
        alreadySubmitted: true,
      });

    render(<BookingFeedbackCard bookingId="bk-4" isEligible />);

    expect(
      await screen.findByText('How was your booking experience?')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '4 - Happy' }));
    const textarea = screen.getByLabelText('Comment (optional)');
    fireEvent.change(textarea, { target: { value: 'Helpful service' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));

    expect(await screen.findByText('Network error')).toBeInTheDocument();
    expect(screen.getByLabelText('Comment (optional)')).toHaveValue(
      'Helpful service'
    );

    // Retry when already submitted hides card
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    await waitFor(() =>
      expect(
        screen.queryByText('How was your booking experience?')
      ).not.toBeInTheDocument()
    );
  });

  it('calls skip with null rating/comment and hides the card', async () => {
    feedbackService.getBookingFeedback.mockResolvedValue({
      data: null,
      error: null,
    });
    feedbackService.submitBookingFeedback.mockResolvedValue({
      data: { booking_id: 'bk-5', skipped: true },
      error: null,
      alreadySubmitted: false,
    });

    render(<BookingFeedbackCard bookingId="bk-5" isEligible />);

    expect(
      await screen.findByText('How was your booking experience?')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    await waitFor(() =>
      expect(feedbackService.submitBookingFeedback).toHaveBeenCalledWith({
        bookingId: 'bk-5',
        rating: null,
        comment: null,
        skipped: true,
      })
    );

    expect(
      screen.queryByText('How was your booking experience?')
    ).not.toBeInTheDocument();
  });
});

describe('AdminFeedbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders feedback rows with emoji, rating, comment, customer, reference, and supports filtering', async () => {
    adminService.listAdminFeedback.mockResolvedValue({
      data: [
        {
          bookingId: 'bk-1',
          bookingReference: 'TRV-2026-0010',
          customerName: 'Asha Rao',
          rating: 5,
          comment: 'Quick confirmation!',
          createdAt: '2026-12-28T10:00:00Z',
        },
      ],
      error: null,
    });

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>
    );

    expect((await screen.findAllByText('TRV-2026-0010')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('😄').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/5 \/ 5/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Quick confirmation!').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Asha Rao').length).toBeGreaterThanOrEqual(1);

    fireEvent.change(screen.getByLabelText('Filter by rating'), {
      target: { value: '5' },
    });

    await waitFor(() =>
      expect(adminService.listAdminFeedback).toHaveBeenCalledWith({
        rating: '5',
      })
    );
  });
});
