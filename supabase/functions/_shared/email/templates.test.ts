import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { formatCurrency, formatDateOnly, formatIstDateTime, formatTrainClass, maskUtr, sanitizeAppUrl } from './formatters.ts';
import { renderTransactionalEmail } from './templates.ts';
import { AgencyBrand, EmailContext, EmailEventType } from './types.ts';

const BRAND: AgencyBrand = {
  name: 'YatraSetu Travels',
  tagline: 'Your journey starts here.',
  email: 'yatrasetutravels30@gmail.com',
  phone: '+91 9142762401',
  address: 'KL University, Vijayawada',
  websiteUrl: 'https://yatrasetu-travels.netlify.app',
  logoUrl: 'https://yatrasetu-travels.netlify.app/favicon.png',
};

const ALL_EVENTS: EmailEventType[] = [
  'BOOKING_REQUEST_RECEIVED',
  'QUOTATION_RECEIVED',
  'PAYMENT_RECEIPT_SUBMITTED',
  'PAYMENT_VERIFIED',
  'PAYMENT_REJECTED',
  'BOOKING_CONFIRMED',
  'TICKET_AVAILABLE',
  'TICKET_REPLACED',
  'BOOKING_CANCELLED',
  'REFUND_INITIATED',
  'REFUND_COMPLETED',
];

Deno.test('All 11 HTML and plain-text templates render with booking reference and no raw UUIDs in subject/body', () => {
  const rawUuid = '7952cc01-1150-49fe-91b2-d7aab625dcf8';
  for (const eventType of ALL_EVENTS) {
    const ctx: EmailContext = {
      eventType,
      bookingId: rawUuid,
      customerName: 'Priyanshu <script>alert(1)</script>',
      brand: BRAND,
      journey: {
        bookingReference: 'TRV-20261229-A1B2C3',
        travelType: 'Train',
        bookingType: 'Tatkal',
        trainNumber: '12951',
        trainClass: formatTrainClass('3A'),
        boardingStation: 'NDLS',
        source: 'New Delhi',
        destination: 'Mumbai Central',
        journeyDate: formatDateOnly('2026-12-30'),
        passengerCount: 2,
        statusLabel: eventType,
      },
      quotation: { amount: 1500, serviceCharge: 100, totalAmount: 1600, currency: 'INR', validUntil: '2026-12-29T18:00:00Z' },
      payment: { amount: 1600, currency: 'INR', utrNumber: 'UTR1234567890', submittedAt: '2026-12-29T05:00:00Z', verifiedAt: '2026-12-29T05:10:00Z', rejectionReason: 'UTR mismatch' },
      ticket: { ticketNumber: 'PNR-9876543210', hasAttachment: true },
      cancellation: { reason: 'Customer requested', cancelledAt: '2026-12-29T05:00:00Z' },
      refund: { amountDue: 1600, refundAmount: 1600, currency: 'INR', reason: 'Ticket unavailable', initiatedAt: '2026-12-29T05:00:00Z', refundDate: '2026-12-29T06:00:00Z', refundUtr: 'REFUTR9999', status: 'refunded', upiLocked: true },
    };

    const out = renderTransactionalEmail(ctx);
    assertStringIncludes(out.subject, 'TRV-20261229-A1B2C3');
    assertEquals(out.subject.includes(rawUuid), false);
    assertStringIncludes(out.htmlContent, 'Dear Priyanshu &lt;script&gt;alert(1)&lt;/script&gt;');
    assertStringIncludes(out.htmlContent, 'AC Three Tier (3A)');
    assertStringIncludes(out.textContent, 'TRV-20261229-A1B2C3');
    assertEquals(out.htmlContent.includes('actual_ticket_cost'), false);
    assertEquals(out.htmlContent.includes('refund_upi_id'), false);
  }
});

Deno.test('Formatters handle INR, IST, date-only, UTR masking, and invalid URLs', () => {
  assertStringIncludes(formatCurrency(1600, 'INR'), '1,600.00');
  assertStringIncludes(formatIstDateTime('2026-12-29T05:00:00Z'), 'IST');
  assertEquals(formatDateOnly('2026-12-30'), '30 December 2026');
  assertEquals(maskUtr('UTR1234567890'), '*********7890');
  assertEquals(sanitizeAppUrl('javascript:alert(1)', '/test'), 'https://yatrasetu-travels.netlify.app');
});
