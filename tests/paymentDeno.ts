import { renderReceipt } from '../supabase/functions/_shared/paymentReceiptPdf.ts';
const bytes = await renderReceipt({
  receiptNumber: 'TEST-ONLY', agencyName: 'YatraSetu Travels', customerName: 'आशु Kumar',
  customerEmail: 'test@example.invalid', bookingReference: 'TEST', travelType: 'Train',
  source: 'A', destination: 'B', journeyDate: '2027-01-01', passengerCount: 1,
  bookingAmount: 100, serviceCharge: 10, amount: 110, currency: 'INR',
  paymentId: 'pay_test', orderId: 'order_test', paidAt: '2027-01-01T00:00:00Z',
});
if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Invalid PDF');
console.log('Deno receipt rendering passed.');
