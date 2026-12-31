import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { PDFDocument } from 'pdf-lib';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['supabase/functions/_shared/refundAcknowledgement.ts'],
  bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
  plugins: [{ name: 'node-pdf-lib', setup(plugin) {
    plugin.onLoad({ filter: /refundAcknowledgement\.ts$/ }, async args => ({
      contents: (await readFile(args.path, 'utf8')).replace('npm:pdf-lib@1.17.1', 'pdf-lib'), loader: 'ts',
    }));
  } }],
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
for (const method of ['original', 'external']) {
  const bytes = await module.exports.renderRefundAcknowledgement({ id: 'test-case', method, currency: 'INR',
    original_paise: 11000, approved_paise: 5000, processed_at: '2027-01-04T10:00:00Z',
    booking_reference: 'TEST-BOOKING', payment_reference: 'pay_test', receipt_number: 'TEST-RECEIPT',
    gateway_refund_id: 'rfnd_test', external_utr: 'UTRTEST', destination_mask: 't***@upi' });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.match(pdf.getTitle(), /Refund acknowledgement/);
}
console.log('Provider and external refund acknowledgement PDFs rendered and parsed.');
