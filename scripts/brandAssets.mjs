// Makes every picture that carries the logo or the name, from brand.json and the drawings in brand/: `npm run brand`.
// brand/logo.svg: emblem with the words. brand/emblem.svg: without the words. brand/icon.svg: a simple form for small sizes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const brand = JSON.parse(readFileSync('brand.json', 'utf8'));
const R = 'android/app/src/main/res';
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const RECEIPT = 'receipt', ICO = 'public/favicon.ico';
// file, size, drawing, share of the picture it fills, background, one colour only
const jobs = [
  ['src/assets/logo.png', 256, 'emblem', 1], ['src/assets/logo-small.webp', 160, 'emblem', 1], [RECEIPT, 256, 'emblem', 1],
  ['public/icon-192.png', 192, 'icon', 0.86, brand.colours.icon], ['public/icon-512.png', 512, 'icon', 0.86, brand.colours.icon],
  ['public/icon-maskable-512.png', 512, 'icon', 0.66, brand.colours.icon], ['public/favicon.png', 96, 'icon', 1], [ICO, 48, 'icon', 1],
  ['public/logo-email.png', 224, 'emblem', 0.92, '#FFFFFF'], // the head of every e-mail, the same logo as at the top of the website
  ['android/store/icon-512.png', 512, 'icon', 0.8, brand.colours.icon],
  ...Object.entries(DENSITY).flatMap(([d, x]) => [
    [`${R}/mipmap-${d}/ic_launcher.png`, 48 * x, 'icon', 0.86, brand.colours.icon],
    [`${R}/mipmap-${d}/ic_front.png`, 108 * x, 'icon', 0.56],
    [`${R}/mipmap-${d}/ic_mono.png`, 108 * x, 'icon', 0.56, null, '#FFFFFF'],
    [`${R}/drawable-${d}/ic_notice.png`, 24 * x, 'icon', 0.98, null, '#FFFFFF'],
  ]),
  [`${R}/drawable-nodpi/splash.png`, 640, 'logo', 0.9],
];
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const inline = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const art = Object.fromEntries(['logo', 'emblem', 'icon'].map((n) => [n, inline(`brand/${n}.svg`, 'image/svg+xml')]));
const save = (file, bytes) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); };

const made = await page.evaluate(async ([jobs, art]) => {
  const out = [];
  for (const [file, size, drawing, share, back, single] of jobs) {
    const img = new Image(); img.src = art[drawing]; img.width = img.height = size; await img.decode();
    const c = new OffscreenCanvas(size, size); const g = c.getContext('2d', { alpha: !back }); g.imageSmoothingQuality = 'high';
    if (back) { g.fillStyle = back; g.fillRect(0, 0, size, size); }
    const n = size * share; g.drawImage(img, (size - n) / 2, (size - n) / 2, n, n);
    if (single) { g.globalCompositeOperation = 'source-in'; g.fillStyle = single; g.fillRect(0, 0, size, size); }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: file.endsWith('.webp') ? 'image/webp' : 'image/png', quality: 0.92 })).arrayBuffer());
    let text = ''; for (const b of bytes) text += String.fromCharCode(b);
    out.push([file, btoa(text)]);
  }
  return out;
}, [jobs, art]);
let receiptEmblem = '';
for (const [file, data] of made) {
  if (file === RECEIPT) receiptEmblem = data;
  // An .ico is a list of pictures: here one PNG of 48 pixels behind a head of 22 bytes. Search engines ask for this name first.
  else if (file === ICO) { const png = Buffer.from(data, 'base64'), head = Buffer.alloc(22); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = head[7] = 48; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18); save(file, Buffer.concat([head, png])); }
  else save(file, Buffer.from(data, 'base64'));
}

// The head of receipts: emblem, name and tagline in one line.
const wide = await browser.newPage({ viewport: { width: 420, height: 104 }, deviceScaleFactor: 2 });
await wide.setContent(`<style>@font-face{font-family:H;src:url(${inline('node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2', 'font/woff2')});font-weight:100 900}*{margin:0}body{display:flex;align-items:center;gap:14px;height:104px;font-family:H;background:transparent}h1{font-size:50px;line-height:1;font-weight:850;letter-spacing:-.02em;color:${brand.colours.ink}}p{margin-top:5px;font-size:18px;line-height:1.2;font-weight:650;color:${brand.colours.accent}}</style><img src="${art.emblem}" width="104" height="104"><div><h1>${brand.name}</h1><p>${brand.tagline}</p></div>`);
await wide.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]));
save('supabase/functions/_shared/receiptLogo.ts', `export const defaultReceiptLogo = '${receiptEmblem}';\nexport const receiptHead = '${(await wide.screenshot({ omitBackground: true })).toString('base64')}';\n`);

// The wide picture at the top of the store page, and the picture that WhatsApp and others show with a link.
const font = (name) => inline(`node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, 'font/woff2');
const fonts = `@font-face{font-family:B;src:url(${font('bricolage-grotesque')});font-weight:200 800}@font-face{font-family:H;src:url(${font('hanken-grotesk')});font-weight:100 900}*{margin:0;box-sizing:border-box}`;
const picture = async (width, height, html) => { await page.setViewportSize({ width, height }); await page.setContent(html); await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])); };
await picture(1024, 500, `<style>${fonts}
  body{width:1024px;height:500px;background:${brand.colours.ink};color:#fff;font-family:B;display:flex;align-items:center;gap:56px;padding:0 64px}
  .mark{flex:none;width:380px;height:380px;border-radius:56px;background:${brand.colours.icon};display:grid;place-items:center}
  h1{font-size:92px;font-weight:700;line-height:1;letter-spacing:-.02em}p{margin-top:24px;font-size:34px;line-height:1.3;font-weight:600;color:${brand.colours.glow}}p.small{margin-top:14px;font-size:21px;font-weight:500;color:#DCE4F5}</style>
  <div class="mark"><img src="${art.emblem}" width="336" height="336"></div><div><h1>${brand.name}</h1><p>${brand.tagline}</p><p class="small">Bike and car pooling. Train and flight tickets.</p></div>`);
save('android/store/feature-1024x500.png', await page.screenshot());
await picture(1200, 630, `<style>${fonts}
  body{width:1200px;height:630px;position:relative;overflow:hidden;color:#fff;font-family:B;background:radial-gradient(circle at 78% 45%,#2a2238,${brand.colours.ink} 62%)}
  .top{position:absolute;left:64px;top:48px;display:flex;align-items:center;gap:20px;font-size:44px;font-weight:700}.top span{width:84px;height:84px;border-radius:20px;background:#fff;display:grid;place-items:center}
  h1{position:absolute;left:64px;top:192px;font-size:82px;line-height:.95;font-weight:700;letter-spacing:-.02em}h1 b{color:${brand.colours.glow};font-weight:700}
  p{position:absolute;left:64px;top:472px;width:470px;font:400 29px/1.45 H;color:#CBD5E1}.hero{position:absolute;right:28px;top:118px;width:632px}</style>
  <img class="hero" src="${inline('src/assets/ridemate-hero.webp', 'image/webp')}"><div class="top"><span><img src="${art.emblem}" width="76" height="76"></span>${brand.name}</div>
  <h1>Har safar,<br><b>yaari<br>ke saath.</b></h1><p>Bike and car pooling, train and flight tickets</p>`);
save('public/og.jpg', await page.screenshot({ type: 'jpeg', quality: 88 }));
await browser.close();
console.log(`${jobs.length + 2} pictures made`);
