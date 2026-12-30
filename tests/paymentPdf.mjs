import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { PDFDocument } from 'pdf-lib';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const compiled = await build({
  entryPoints: ['supabase/functions/_shared/paymentReceiptPdf.ts'], bundle: true, write: false,
  platform: 'node', format: 'cjs',
  plugins: [{ name: 'deno-npm', setup(build) {
    build.onResolve({ filter: /^npm:/ }, args => ({
      path: args.path.startsWith('npm:pdf-lib@') ? 'pdf-lib' : 'fontkit', external: true,
    }));
  } }],
});
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, module, module.exports);
const bytes = await module.exports.renderReceipt({
  receiptNumber: 'TEST-RECEIPT', agencyName: 'YatraSetu Travels', customerName: 'आशु Kumar',
  customerEmail: 'test@example.invalid', bookingReference: 'TEST-BOOKING', travelType: 'Train',
  source: 'Vijayawada', destination: 'Delhi', journeyDate: '2027-01-03', passengerCount: 1,
  bookingAmount: 100, serviceCharge: 10, amount: 110, currency: 'INR', method: 'upi',
  paymentId: 'pay_test', orderId: 'order_test', paidAt: '2027-01-01T10:00:00Z',
  generatedAt: '2027-01-01T10:00:00Z', verificationReference: 'TEST-RECEIPT',
});
assert.equal(Buffer.from(bytes.subarray(0, 5)).toString(), '%PDF-');
const pdf = await PDFDocument.load(bytes);
assert.equal(pdf.getPageCount(), 1);
assert.equal(pdf.getTitle(), 'Payment Receipt TEST-RECEIPT');
console.log('PDF receipt rendered and parsed successfully.');
