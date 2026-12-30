import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RazorpayCheckout from '../components/payment/RazorpayCheckout';

const { open, refresh } = vi.hoisted(() => ({ open: vi.fn(), refresh: vi.fn() }));
vi.mock('../services/razorpayService', () => ({
  openRazorpayCheckout: open, refreshRazorpayPayment: refresh,
}));

describe('payment feedback', () => {
  beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); });

  it('keeps a failed attempt visible after checkout closes and allows retry', async () => {
    const update = vi.fn();
    open.mockImplementation(async options => {
      options.onFailure('Bank declined');
      options.onDismiss();
    });
    render(<RazorpayCheckout bookingId="booking" quotationId="quote" onUpdate={update} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay with Razorpay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Payment Failed');
    expect(screen.getByText('Bank declined')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry Payment' })).toBeEnabled();
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps an uncertain payment pending until the server reconciles it', async () => {
    const update = vi.fn();
    open.mockImplementation(async options => { options.onVerifying(); options.onResult(false); });
    refresh.mockResolvedValue({ status: 'payment_verified' });
    render(<RazorpayCheckout bookingId="booking" quotationId="quote" onUpdate={update} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay with Razorpay' }));
    await screen.findByText('Payment Processing');
    expect(screen.queryByRole('button', { name: 'Retry Payment' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh payment status' }));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
  });

  it('does not mark a dismissed checkout paid', async () => {
    const update = vi.fn();
    open.mockImplementation(async options => options.onDismiss());
    render(<RazorpayCheckout bookingId="booking" quotationId="quote" onUpdate={update} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay with Razorpay' }));
    await screen.findByText('Payment Not Completed');
    expect(update).not.toHaveBeenCalled();
  });
});
