import { PDFDocument, PDFName, PDFString, popGraphicsState, pushGraphicsState, rgb, setLineWidth, setStrokingRgbColor, setTextRenderingMode, TextRenderingMode, type PDFFont } from 'npm:pdf-lib@1.17.1';
import * as fontkit from 'npm:fontkit@2.0.4';
import qrcode from 'npm:qrcode-generator@1.4.4';
import { receiptHead } from './receiptLogo.ts';
import { receiptFonts } from './receiptFonts.ts';
import { siteUrl } from './site.ts';
import { COMPANY, SUPPORT_EMAIL } from './brand.ts';

export const VERIFY_ORIGIN = siteUrl();
export const verificationUrl = (token: string) => VERIFY_ORIGIN + '/verify-receipt?token=' + encodeURIComponent(token);
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ink = rgb(.043,.09,.224), muted = rgb(.31,.37,.45), rule = rgb(.80,.84,.89), accent = rgb(.76,.255,.047);
const glow = rgb(1,.604,.361), soft = rgb(.953,.965,.984), green = rgb(.02,.42,.28), white = rgb(1,1,1);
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
  doc.setCreator(COMPANY); doc.setProducer(COMPANY);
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
  // The font has one weight. A thin outline in the same colour makes the headings stronger.
  function strong(s: string,x: number,y: number,size: number,color = ink) {
    page.pushOperators(pushGraphicsState(),setTextRenderingMode(TextRenderingMode.FillAndOutline),setLineWidth(size*.028),
      setStrokingRgbColor(color.red,color.green,color.blue));
    draw(s,x,y,size,color); page.pushOperators(popGraphicsState());
  }
  const right = (s: string,x: number,y: number,size: number,color = ink,how = draw) => how(s,x-width(s,size),y,size,color);
  const strip = () => { page.drawRectangle({x:0,y:833,width:595.28,height:9,color:ink}); page.drawRectangle({x:455,y:833,width:140.28,height:9,color:glow}); };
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
  const refund = kind === 'refund';
  strip();
  const head = await doc.embedPng(decode(receiptHead));
  page.drawImage(head,{x:42,y:764,width:head.width*50/head.height,height:50});
  right(refund ? 'Refund Acknowledgement' : 'Payment Receipt',553,797,17,ink,strong);
  right(meta.receiptNumber,553,780,10,muted); right('Issued ' + ist(meta.signedAt),553,766,9,muted);
  // The amount first: it is what most people look for.
  page.drawRectangle({x:42,y:662,width:511,height:84,color:soft}); page.drawRectangle({x:42,y:662,width:5,height:84,color:glow});
  draw(refund ? 'Refund amount' : 'Total amount paid',62,720,10,muted);
  strong(money(s.amount,s.currency),62,684,27);
  const badge = refund ? (s.refundMethod === 'original' ? 'PROCESSED' : 'RECORDED') : 'PAID', badgeWidth = width(badge,10)+24;
  page.drawRectangle({x:535-badgeWidth,y:708,width:badgeWidth,height:22,color:green}); strong(badge,535-badgeWidth+12,715.5,10,white);
  right(ist(refund ? s.processedAt : s.paidAt),535,684,9,muted);
  if (meta.sample) right('SAMPLE / TEST DATA',535,670,8,accent);
  strong(refund ? 'Refund details' : 'Customer and booking',42,632,12.5);
  function field(label: string,value: unknown,x: number,y: number,max=235,lines=2) {
    const text = String(value ?? 'Unavailable');
    draw(label,x,y,9,muted);
    if (fit(text,x,y-16,max,lines)) continued.push({label,value:text});
  }
  if (!refund) {
    field('Customer',s.customerName,42,610); field('Booking reference',s.bookingReference,306,610);
    field('Travel service',s.travelType,42,560); field('Journey date',ist(s.journeyDate,true),306,560);
    field('Route',String(s.source || '')+' to '+String(s.destination || ''),42,510,500,3);
    line(446); strong('Payment details',42,424,12.5);
    field('Razorpay payment ID',s.paymentId,42,402); field('Payment date',ist(s.paidAt),306,402);
    field('Payment method',s.method,42,352); field('Payment status','Paid',306,352);
  } else {
    field('Original receipt',s.originalReceipt,42,610); field('Booking reference',s.bookingReference,306,610);
    field('Original payment amount',money(s.originalAmount,s.currency),42,560); field('Refund reference',s.refundReference,306,560);
    field('Processing date',ist(s.processedAt),42,510); field('Recorded status',s.refundMethod === 'original' ?
      'Provider confirmed processed' : 'External refund recorded manually',306,510);
    line(446); strong('Refund status',42,424,12.5);
    fit(s.refundMethod === 'original' ? 'Razorpay reported the refund as processed. Bank credit may take additional time.' :
      'An administrator recorded an external refund. Bank credit has not been independently verified.',42,400,500,3,10);
  }
  page.drawRectangle({x:42,y:100,width:511,height:206,color:white,borderColor:rule,borderWidth:.8});
  strong('Digital authentication',60,280,12.5);
  draw(`Digitally signed by ${COMPANY}`,60,257,10);
  draw('Authorized Automated Signing System',60,241,9,muted);
  draw('Signed ' + ist(meta.signedAt),60,225,9,muted);
  draw('Verification code',60,201,9,muted);
  fit(meta.token,60,187,340,2,8);
  const url = verificationUrl(meta.token);
  strong('Verify receipt online',60,140,10,accent); draw(VERIFY_ORIGIN,60,124,9,muted);
  const annotation = doc.context.obj({ Type:'Annot', Subtype:'Link', Rect:[60,120,240,152], Border:[0,0,0],
    A:{ Type:'Action', S:'URI', URI:PDFString.of(url) } });
  page.node.set(PDFName.of('Annots'),doc.context.obj([doc.context.register(annotation)]));
  const qr = qrcode(0,'M'); qr.addData(url,'Byte'); qr.make();
  const count = qr.getModuleCount(), cell = 116/(count+8), x0=425, y0=162;
  page.drawRectangle({x:x0,y:y0,width:116,height:116,color:rgb(1,1,1)});
  for (let r=0;r<count;r++) for (let c=0;c<count;c++) if (qr.isDark(r,c))
    page.drawRectangle({x:x0+(c+4)*cell,y:y0+(count+3-r)*cell,width:cell,height:cell,color:rgb(0,0,0)});
  draw('Scan to verify',x0+58-width('Scan to verify',9)/2,146,9,muted);
  draw('This electronically generated document is cryptographically signed. Scan the QR code to verify its record.',42,78,8,muted);
  draw('Support: ' + SUPPORT_EMAIL,42,62,8,muted);
  const extraPages: { page: typeof page; number: number }[] = [];
  if (continued.length) {
    let y = 720;
    const add = () => {
      page = doc.addPage([595.28,841.89]); extraPages.push({page,number:extraPages.length+2});
      strip(); strong(COMPANY,42,797,17); draw(meta.receiptNumber,42,777,10,muted);
      line(752); strong('Continued details',42,723,14); y = 690;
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
  pages.forEach((p,i) => p.drawText('Page ' + (i+1) + ' of ' + total,{x:507,y:62,size:8,color:muted,font:fonts[1].font}));
  return await doc.save();
}
