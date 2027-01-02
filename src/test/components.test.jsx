import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import QuotationCard from '../components/payment/QuotationCard';
import PaymentUploadForm from '../components/payment/PaymentUploadForm';

describe('QuotationCard', () => {
  it('never renders draft quotations', () => {
    const { container } = render(
      <QuotationCard
        quotation={{
          id: '1',
          status: 'draft',
          amount: 1000,
          serviceCharge: 100,
          totalAmount: 1100,
          validUntil: '2099-01-01T00:00:00Z',
        }}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('disables accept and reject buttons when quotation is expired', () => {
    render(
      <QuotationCard
        quotation={{
          id: '1',
          status: 'sent',
          amount: 1000,
          serviceCharge: 100,
          totalAmount: 1100,
          currency: 'INR',
          validUntil: '2020-01-01T00:00:00Z',
        }}
      />
    );
    expect(screen.getByRole('button', { name: /accept quotation/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /reject quotation/i })).toBeDisabled();
  });
});

describe('PaymentUploadForm', () => {
  it('renders enabled submit button and UTR + receipt inputs', () => {
    render(
      <PaymentUploadForm
        bookingId="b1"
        quotationId="q1"
        amount={1100}
        currency="INR"
      />
    );
    expect(screen.getByLabelText(/utr/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/payment receipt/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /submit payment proof/i })
    ).toBeEnabled();
  });
});
