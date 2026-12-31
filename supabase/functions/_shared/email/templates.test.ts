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

const flightMail = (eventType: string): EmailContext => ({
  eventType, bookingId: '7952cc01-1150-49fe-91b2-d7aab625dcf8', customerName: 'Asha', brand: BRAND,
  journey: { bookingReference: 'TRV-F', travelType: 'Flight', source: 'Hyderabad', destination: 'Delhi', journeyDate: '12 Mar 2027', passengerCount: 1, statusLabel: 'quotation_sent', flight: { cabin: 'business', baggage: 'checked', airline: '<b>Any</b>' } },
  quotation: { amount: 9000, serviceCharge: 300, totalAmount: 9300, currency: 'INR', offer: { airline: 'IndiGo', flight_number: '6E 204', departs_at: '2027-03-12T06:05', arrives_at: '2027-03-12T08:20', cabin: 'economy', stops: 'Non-stop', baggage: '15 kg', cancellation: '<i>fee</i>' } },
});

Deno.test('A flight quotation names the flight with airport times, and escapes free text', () => {
  const { htmlContent } = renderTransactionalEmail(flightMail('QUOTATION_RECEIVED'));
  for (const t of ['IndiGo 6E 204', '12 Mar 2027, 06:05', '12 Mar 2027, 08:20', 'Business', '&lt;b&gt;Any&lt;/b&gt;', '&lt;i&gt;fee&lt;/i&gt;', '9,300.00']) assertStringIncludes(htmlContent, t);
  assertEquals(htmlContent.includes('upload the receipt'), false);
});

Deno.test('The bus notice has no booking table and leads to the bus page', () => {
  const out = renderTransactionalEmail({ ...flightMail('BUS_OPEN'), bookingId: null, quotation: null, journey: { bookingReference: '', travelType: 'Travel', source: '', destination: '', journeyDate: '', passengerCount: 1, statusLabel: 'BUS_OPEN' } });
  assertEquals(out.subject, 'Bus booking is open');
  assertStringIncludes(out.htmlContent, 'https://yatrasetu-travels.netlify.app/bus');
  assertEquals(out.htmlContent.includes('Journey Date'), false);
});

Deno.test('Formatters handle INR, IST, date-only, UTR masking, and invalid URLs', () => {
  assertStringIncludes(formatCurrency(1600, 'INR'), '1,600.00');
  assertStringIncludes(formatIstDateTime('2026-12-29T05:00:00Z'), 'IST');
  assertEquals(formatDateOnly('2026-12-30'), '30 December 2026');
  assertEquals(maskUtr('UTR1234567890'), '*********7890');
  assertEquals(sanitizeAppUrl('javascript:alert(1)', '/test'), 'https://yatrasetu-travels.netlify.app');
});
