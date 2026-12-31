import { PDFDocument, PDFName, PDFString, rgb, type PDFFont } from 'npm:pdf-lib@1.17.1';
import * as fontkit from 'npm:fontkit@2.0.4';
import qrcode from 'npm:qrcode-generator@1.4.4';
import { defaultReceiptLogo } from './receiptLogo.ts';
import { receiptFonts } from './receiptFonts.ts';
import { siteUrl } from './site.ts';

export const VERIFY_ORIGIN = siteUrl();
export const verificationUrl = (token: string) => VERIFY_ORIGIN + '/verify-receipt?token=' + encodeURIComponent(token);
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ink = rgb(.09,.16,.29), muted = rgb(.31,.37,.45), rule = rgb(.80,.84,.89), accent = rgb(.72,.24,.04);
const ist = (v: unknown, dateOnly = false) => {
  const d = new Date(String(v || ''));
  if (!Number.isFinite(d.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-IN', { timeZone: dateOnly ? 'UTC' : 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric', ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit', hour12: true })
  }).format(d) + (dateOnly ? '' : ' IST');
};
const money = (v: unknown, currency: unknown) => (currency === 'INR' ? '₹' : String(currency || '') + ' ') +
  Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function renderSignedReceipt(kind: string, s: Record<string, any>, meta: {
  receiptNumber: string; token: string; signedAt: string; keyId: string; sample?: boolean;
}) {
  const doc = await PDFDocument.create();
  doc.setCreationDate(new Date(meta.signedAt)); doc.setModificationDate(new Date(meta.signedAt));
  doc.setCreator('YatraSetu Travels'); doc.setProducer('YatraSetu Travels');
  doc.setTitle((kind === 'refund' ? 'Refund Acknowledgement ' : 'Payment Receipt ') + meta.receiptNumber);
  doc.registerFontkit(fontkit);
  const fonts = await Promise.all(receiptFonts.map(async f => {
    const font = await doc.embedFont(decode(f.data), { subset: false, features: { liga:false, clig:false, dlig:false } });
    return { font, chars: new Set(font.getCharacterSet()) };
  }));
  let page = doc.addPage([595.28,841.89]);
  const continued: {label:string; value:string}[] = [];
  function runs(value: string) {
    const out: { text: string; font: PDFFont }[] = [];
    // Intl output can contain narrow or non-breaking spaces across runtimes.
    for (const c of value.replace(/\s/gu,' ')) {
      const f = fonts.find(x => x.chars.has(c.codePointAt(0)!));
      if (!f) throw new Error('UNSUPPORTED_RECEIPT_CHARACTER');
      const font = f.font, text = c;
      const last = out[out.length-1]; if (last?.font === font) last.text += text; else out.push({ text,font });
    }
    return out;
  }
  const width = (s: string, size: number) => runs(s).reduce((n,r) => n+r.font.widthOfTextAtSize(r.text,size),0);
  function draw(s: string,x: number,y: number,size: number,color = ink) {
    for (const r of runs(s)) { page.drawText(r.text,{ x,y,size,color,font:r.font }); x += r.font.widthOfTextAtSize(r.text,size); }
  }
  function wrap(s: string, max: number, size: number) {
    const lines: string[] = []; let line = '';
    for (const word of s.split(/\s+/)) {
      if (line && width(line+' '+word,size)>max) { lines.push(line); line=''; }
      for (const c of (line ? ' ' : '') + word) {
        if (line && width(line+c,size)>max) { lines.push(line); line=''; } line+=c;
      }
    }
    if (line) lines.push(line); return lines;
  }
  function fit(s: string,x: number,y: number,max: number,lines: number,size=11) {
    let parts = wrap(s.slice(0,500),max,size);
    while (parts.length>lines && size>7) { size-=.5; parts=wrap(s.slice(0,500),max,size); }
    const overflow = parts.length > lines;
    parts.slice(0,lines).forEach((p,i) => draw(overflow && i === lines-1 ? 'See continued details' : p,x,y-i*13,size));
    return overflow;
  }
  const line = (y: number) => page.drawLine({start:{x:42,y},end:{x:553,y},thickness:.65,color:rule});
  const logo = await doc.embedPng(decode(defaultReceiptLogo));
  const scale = 52 / Math.max(logo.width,logo.height);
  page.drawImage(logo,{x:42,y:766,width:logo.width*scale,height:logo.height*scale});
  draw('YatraSetu Travels',106,797,19); draw(VERIFY_ORIGIN,106,779,9,muted);
  line(752);
  const refund = kind === 'refund';
  draw(refund ? 'Refund Acknowledgement' : 'Payment Receipt',42,720,20);
  draw(meta.receiptNumber,42,699,10,muted);
  draw('Issued ' + ist(meta.signedAt),42,683,9,muted);
  if (meta.sample) draw('SAMPLE / TEST DATA',390,720,10,accent);
  line(667);
  draw(refund ? 'Refund details' : 'Customer and booking',42,644,13);
  function field(label: string,value: unknown,x: number,y: number,max=235,lines=2) {
    const text = String(value ?? 'Unavailable');
    draw(label,x,y,9,muted);
    if (fit(text,x,y-16,max,lines)) continued.push({label,value:text});
  }
  if (!refund) {
    field('Customer',s.customerName,42,619); field('Booking reference',s.bookingReference,306,619);
    field('Travel service',s.travelType,42,565); field('Journey date',ist(s.journeyDate,true),306,565);
    field('Route',String(s.source || '')+' to '+String(s.destination || ''),42,511,500,3);
    line(454); draw('Payment details',42,431,13);
    field('Razorpay payment ID',s.paymentId,42,407); field('Payment date',ist(s.paidAt),306,407);
    field('Payment method',s.method,42,353); field('Payment status','Paid',306,353);
  } else {
    field('Original receipt',s.originalReceipt,42,619); field('Booking reference',s.bookingReference,306,619);
    field('Original payment amount',money(s.originalAmount,s.currency),42,565); field('Refund reference',s.refundReference,306,565);
    field('Processing date',ist(s.processedAt),42,511); field('Recorded status',s.refundMethod === 'original' ?
      'Provider confirmed processed' : 'External refund recorded manually',306,511);
    line(454); draw('Refund status',42,431,13);
    fit(s.refundMethod === 'original' ? 'Razorpay reported the refund as processed. Bank credit may take additional time.' :
      'An administrator recorded an external refund. Bank credit has not been independently verified.',42,405,500,3,10);
  }
  line(314); draw(refund ? 'Refund amount' : 'Total amount paid',42,288,11,muted);
  draw(money(s.amount,s.currency),42,258,22,ink);
  line(240);
  draw('Digital authentication',42,217,13);
  draw('Digitally signed by YatraSetu Travels',42,197,10);
  draw('Authorized Automated Signing System',42,181,9,muted);
  draw('Signed ' + ist(meta.signedAt),42,165,9,muted);
  draw('Verification code',42,145,9,muted);
  fit(meta.token,42,132,365,2,8);
  const url = verificationUrl(meta.token);
  draw('Verify receipt online',42,101,10,accent);
  const annotation = doc.context.obj({ Type:'Annot', Subtype:'Link', Rect:[42,97,165,113], Border:[0,0,0],
    A:{ Type:'Action', S:'URI', URI:PDFString.of(url) } });
  page.node.set(PDFName.of('Annots'),doc.context.obj([doc.context.register(annotation)]));
  const qr = qrcode(0,'M'); qr.addData(url,'Byte'); qr.make();
  const count = qr.getModuleCount(), cell = 104/(count+8), x0=441, y0=116;
  page.drawRectangle({x:x0,y:y0,width:104,height:104,color:rgb(1,1,1)});
  for (let r=0;r<count;r++) for (let c=0;c<count;c++) if (qr.isDark(r,c))
    page.drawRectangle({x:x0+(c+4)*cell,y:y0+(count+3-r)*cell,width:cell,height:cell,color:rgb(0,0,0)});
  line(83);
  draw('This electronically generated document is cryptographically signed. Scan the QR code to verify its record.',42,66,8,muted);
  draw('Support: yatrasetutravels30@gmail.com',42,49,8,muted);
  const extraPages: { page: typeof page; number: number }[] = [];
  if (continued.length) {
    let y = 720;
    const add = () => {
      page = doc.addPage([595.28,841.89]); extraPages.push({page,number:extraPages.length+2});
      draw('YatraSetu Travels',42,797,19); draw(meta.receiptNumber,42,774,10,muted);
      line(752); draw('Continued details',42,723,15); y = 690;
    };
    add();
    for (const item of continued) {
      if (y < 100) add();
      draw(item.label,42,y,10,muted); y -= 18;
      for (const part of wrap(item.value,510,10)) {
        if (y < 75) { add(); draw(item.label + ' (continued)',42,y,10,muted); y -= 18; }
        draw(part,42,y,10); y -= 14;
      }
      y -= 14;
    }
  }
  const pages = doc.getPages(), total = pages.length;
  pages.forEach((p,i) => p.drawText('Page ' + (i+1) + ' of ' + total,{x:490,y:49,size:8,color:muted,font:fonts[1].font}));
  return await doc.save();
}
