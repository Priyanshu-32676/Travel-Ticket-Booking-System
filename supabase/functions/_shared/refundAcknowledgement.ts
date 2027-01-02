import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1';
import { defaultReceiptLogo } from './receiptLogo.ts';
import { COMPANY } from './brand.ts';

export async function renderRefundAcknowledgement(row: Record<string, any>) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold), page = doc.addPage([595, 842]);
  const navy = rgb(0.06, 0.13, 0.27), muted = rgb(0.3, 0.36, 0.44);
  const safe = (v: unknown) => String(v ?? 'Unavailable').replace(/[^\x20-\x7e]/g, '?').slice(0, 85);
  let x = 42;
  try {
    const logo = await doc.embedPng(Uint8Array.from(atob(defaultReceiptLogo), c => c.charCodeAt(0)));
    const scale = Math.min(44 / logo.width, 44 / logo.height);
    page.drawImage(logo, { x, y: 748, width: logo.width * scale, height: logo.height * scale }); x += 54;
  } catch { /* The brand name remains visible if the logo cannot be embedded. */ }
  page.drawText(COMPANY, { x, y: 762, size: 19, font: bold, color: navy });
  page.drawText('REFUND ACKNOWLEDGEMENT', { x: 42, y: 705, size: 18, font: bold, color: navy });
  const date = row.processed_at ? new Date(row.processed_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : 'Unavailable';
  const fields = [
    ['Acknowledgement', 'RA-' + row.id], ['Original receipt', row.receipt_number],
    ['Booking reference', row.booking_reference], ['Payment reference', row.payment_reference],
    ['Original amount', `${row.currency} ${(Number(row.original_paise)/100).toFixed(2)}`],
    ['Refund amount', `${row.currency} ${(Number(row.approved_paise)/100).toFixed(2)}`],
    ['Method', row.method === 'original' ? 'Razorpay original payment method' : 'External transfer, manually recorded'],
    ['Reference', row.gateway_refund_id || row.external_utr], ['Processed date (IST)', date],
    ['Status', row.method === 'original' ? 'Provider confirmed processed' : 'Manually recorded as processed'],
    ['Destination', row.method === 'external' ? row.destination_mask : 'Original payment method'],
  ];
  let y = 665;
  for (const [label, value] of fields) {
    page.drawText(label, { x: 42, y, size: 10, font, color: muted });
    page.drawText(safe(value), { x: 42, y: y - 17, size: 10, font: bold, color: navy }); y -= 47;
  }
  page.drawText('This acknowledgement does not confirm credit to a bank account.', { x: 42, y: 75, size: 9, font, color: muted });
  doc.setTitle('Refund acknowledgement RA-' + row.id);
  return await doc.save();
}
