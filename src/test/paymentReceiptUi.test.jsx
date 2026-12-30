import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PaymentSuccess from '../components/payment/PaymentSuccess';

vi.mock('../services/digitalReceiptService', () => ({ getReceiptUrl: vi.fn() }));

const booking = {
  id: 'booking', reference: 'YST-TEST', status: 'payment_verified',
  payment: { id: 'payment', amount: 110, currency: 'INR', utrNumber: 'pay_test',
    method: 'upi', paidAt: '2027-01-01T10:00:00Z', receipt: {
      id: 'receipt', receipt_number: 'YST-RCP-TEST', generation_state: 'ready',
    } },
};
const show = value => render(<MemoryRouter><PaymentSuccess booking={value} /></MemoryRouter>);

describe('verified payment confirmation', () => {
  it('shows receipt actions and keeps ticket confirmation separate', () => {
    show(booking);
    expect(screen.getByText('Payment Successful')).toBeInTheDocument();
    expect(screen.getByText(/notify you once your ticket is confirmed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download Receipt' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Dashboard' })).toHaveAttribute('href', '/customer');
  });
  it('keeps payment successful while the receipt is being prepared', () => {
    show({ ...booking, payment: { ...booking.payment, receipt: { generation_state: 'pending' } } });
    expect(screen.getByText('Payment Successful')).toBeInTheDocument();
    expect(screen.getByText(/digital receipt is being prepared/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download Receipt' })).not.toBeInTheDocument();
  });
});
