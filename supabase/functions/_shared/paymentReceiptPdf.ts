import { PDFDocument, rgb, type PDFFont } from 'npm:pdf-lib@1.17.1';
import * as fontkit from 'npm:fontkit@2.0.4';
import { defaultReceiptLogo } from './receiptLogo.ts';
import { receiptFonts } from './receiptFonts.ts';
import { COMPANY } from './brand.ts';

type Snapshot = Record<string, string | number | null>;
const navy = rgb(0.06, 0.13, 0.27), muted = rgb(0.29, 0.35, 0.43), green = rgb(0.04, 0.42, 0.28);
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const money = (v: unknown) => 'INR ' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (v: unknown, dateOnly = false) => {
  const d = new Date(String(v || ''));
  if (Number.isNaN(d.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-IN', { timeZone: dateOnly ? 'UTC' : 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit', hour12: true }) }).format(d) + (dateOnly ? '' : ' IST');
};

export async function renderReceipt(s: Snapshot, logo?: Uint8Array) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = await Promise.all(receiptFonts.map(async f => {
    const font = await doc.embedFont(decode(f.data), { subset: false });
    return { font, chars: new Set(font.getCharacterSet()) };
  }));
  let page = doc.addPage([595.28, 841.89]);
  const height = page.getHeight();
  function runs(value: string) {
    const result: { text: string; font: PDFFont }[] = [];
    for (const char of value.replace(/[\r\n\t]/g, ' ')) {
      const found = fonts.find(f => f.chars.has(char.codePointAt(0)!));
      const font = found?.font || fonts[0].font;
      const text = found ? char : '[U+' + char.codePointAt(0)!.toString(16).toUpperCase() + ']';
      const last = result[result.length - 1];
      if (last?.font === font) last.text += text;
      else result.push({ text, font });
    }
    return result;
  }
  const width = (text: string, size: number) => runs(text).reduce((sum, r) => sum + r.font.widthOfTextAtSize(r.text, size), 0);
  function draw(text: string, x: number, y: number, size: number, color = navy) {
    for (const r of runs(text)) {
      page.drawText(r.text, { x, y, size, color, font: r.font });
      x += r.font.widthOfTextAtSize(r.text, size);
    }
  }
  function wrap(text: string, max: number, size: number) {
    const lines: string[] = []; let line = '';
    for (const word of text.split(/\s+/)) {
      if (line && width(line + ' ' + word, size) > max) { lines.push(line); line = ''; }
      for (const char of (line ? ' ' : '') + word) {
        if (line && width(line + char, size) > max) { lines.push(line); line = ''; }
        line += char;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  let logoWidth = 0;
  for (const candidate of [logo, decode(defaultReceiptLogo)]) {
    if (!candidate?.length) continue;
    try {
      const image = candidate[0] === 0x89 ? await doc.embedPng(candidate) : await doc.embedJpg(candidate);
      const scale = Math.min(48 / image.width, 48 / image.height);
      page.drawImage(image, { x: 42, y: height - 88, width: image.width * scale, height: image.height * scale });
      logoWidth = 58;
      break;
    } catch { /* Use the application's bundled logo when a configured format is unsupported. */ }
  }
  const text = (key: string, fallback = 'Unavailable') => String(s[key] ?? fallback);
  const header = wrap(text('agencyName', COMPANY).slice(0, 120), 500 - logoWidth, 19).slice(0, 2);
  header.forEach((line, i) => draw(line, 42 + logoWidth, height - 57 - i * 22, 19));
  let y = height - 106;
  for (const line of wrap([s.agencyAddress, s.agencyPhone, s.agencyEmail].filter(Boolean).join(' | '), 505, 9).slice(0, 3)) {
    draw(line, 42, y, 9, muted); y -= 13;
  }
  y -= 12;
  page.drawLine({ start: { x: 42, y }, end: { x: 553, y }, thickness: 1, color: navy });
  y -= 31; draw('PAYMENT RECEIPT', 42, y, 21); draw('PAID', 500, y, 12, green);
  y -= 21; draw(text('receiptNumber'), 42, y, 11, muted);
  y -= 27;
  const section = (title: string) => { draw(title, 42, y, 12); y -= 19; };
  const newPage = () => {
    page = doc.addPage([595.28, 841.89]); y = height - 48;
    draw('PAYMENT RECEIPT · ' + text('receiptNumber'), 42, y, 11, muted); y -= 28;
  };
  const row = (label: string, value: string) => {
    if (y < 130) newPage();
    draw(label, 42, y, 9, muted);
    for (const line of wrap(value.slice(0, 300), 355, 10)) { if (y < 130) newPage(); draw(line, 198, y, 10); y -= 14; }
    y -= 3;
  };
  section('Customer and booking');
  row('Customer', text('customerName')); row('Email', text('customerEmail'));
  row('Booking reference', text('bookingReference')); row('Travel', text('travelType') + ' | ' + text('source') + ' to ' + text('destination'));
  row('Journey date', date(s.journeyDate, true)); row('Passengers', text('passengerCount'));
  y -= 7; section('Payment summary');
  row('Booking amount', money(s.bookingAmount)); row('Service charge', money(s.serviceCharge));
  if (Number(s.discount) > 0) row('Coupon discount', '-' + money(s.discount));
  row('Payment method', text('method')); row('Payment date', date(s.paidAt));
  row('Razorpay payment ID', text('paymentId')); row('Razorpay order ID', text('orderId'));
  row('Generated', date(s.generatedAt)); row('Verification reference', text('verificationReference'));
  y -= 6;
  if (y < 145) newPage();
  page.drawLine({ start: { x: 42, y }, end: { x: 553, y }, thickness: 1, color: navy });
  y -= 23; draw('Total paid', 42, y, 12); draw(money(s.amount), 355, y, 15, green);
  y = Math.min(y - 30, 90);
  for (const line of [`Thank you for choosing ${COMPANY}.`,
    'This is a computer-generated payment receipt. No physical signature is required.',
    'This receipt confirms payment only and does not constitute a confirmed travel ticket.']) {
    for (const part of wrap(line, 510, 8)) { draw(part, 42, y, 8, muted); y -= 11; }
  }
  doc.setTitle('Payment Receipt ' + text('receiptNumber'));
  return await doc.save();
}
