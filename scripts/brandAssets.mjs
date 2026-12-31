// Makes every icon and store picture from the logo and brand.json: `npm run brand`.
// For a new brand: replace the logo file, set "emblem" (left, top, right, bottom of the picture without the words, as parts of 1), run this once and commit the result.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

const brand = JSON.parse(readFileSync('brand.json', 'utf8'));
const R = 'android/app/src/main/res';
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// file, width, height, part of the logo, share of the picture it fills, background, one colour only
const jobs = [
  ['public/icon-192.png', 192, 192, 'all', 1, brand.colours.icon], ['public/icon-512.png', 512, 512, 'all', 1, brand.colours.icon],
  ['public/icon-maskable-512.png', 512, 512, 'emblem', 0.62, brand.colours.icon], ['public/favicon.png', 64, 64, 'emblem', 0.96],
  ['android/store/icon-512.png', 512, 512, 'emblem', 0.8, brand.colours.icon],
  ...Object.entries(DENSITY).flatMap(([d, x]) => [
    [`${R}/mipmap-${d}/ic_launcher.png`, 48 * x, 48 * x, 'emblem', 0.86, brand.colours.icon],
    [`${R}/mipmap-${d}/ic_front.png`, 108 * x, 108 * x, 'emblem', 0.56],
    [`${R}/mipmap-${d}/ic_mono.png`, 108 * x, 108 * x, 'emblem', 0.56, null, '#FFFFFF'],
    [`${R}/drawable-${d}/ic_notice.png`, 24 * x, 24 * x, 'emblem', 0.96, null, '#FFFFFF'],
  ]),
  [`${R}/drawable-nodpi/splash.png`, 640, 640, 'all', 0.9],
];
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
const logo = `data:image/png;base64,${readFileSync(brand.logo.file).toString('base64')}`;
const save = (file, bytes) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); };
const made = await page.evaluate(async ([jobs, logo, box]) => {
  const img = new Image(); img.src = logo; await img.decode();
  const half = (c) => { const n = new OffscreenCanvas(c.width >> 1, c.height >> 1); const g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, n.width, n.height); return n; };
  const out = [];
  for (const [file, w, h, part, share, back, single] of jobs) {
    const [l, t, r, b] = part === 'all' ? [0.04, 0.03, 0.935, 0.94] : box;
    let src = new OffscreenCanvas(Math.round((r - l) * img.width), Math.round((b - t) * img.height));
    src.getContext('2d').drawImage(img, -l * img.width, -t * img.height);
    const k = (Math.min(w, h) * share) / Math.max(src.width, src.height);
    let s = k; while (s < 0.5) { src = half(src); s *= 2; }
    const c = new OffscreenCanvas(w, h); const g = c.getContext('2d', { alpha: !back }); g.imageSmoothingQuality = 'high';
    if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); }
    g.drawImage(src, (w - src.width * s) / 2, (h - src.height * s) / 2, src.width * s, src.height * s);
    if (single) { g.globalCompositeOperation = 'source-in'; g.fillStyle = single; g.fillRect(0, 0, w, h); }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let text = ''; for (const n of bytes) text += String.fromCharCode(n);
    out.push([file, btoa(text)]);
  }
  return out;
}, [jobs, logo, brand.logo.emblem]);
for (const [file, data] of made) save(file, Buffer.from(data, 'base64'));

// The wide picture at the top of the store page.
const font = readFileSync('node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2').toString('base64');
const e = brand.logo.emblem; const size = 330; const scale = size / Math.max(e[2] - e[0], e[3] - e[1]);
await page.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${font});font-weight:200 800}*{margin:0;box-sizing:border-box}
  body{width:1024px;height:500px;background:${brand.colours.ink};color:#fff;font-family:B;display:flex;align-items:center;gap:56px;padding:0 64px}
  .mark{flex:none;width:380px;height:380px;border-radius:56px;background:${brand.colours.icon};display:grid;place-items:center}.mark i{width:${size}px;height:${size}px;background:url(${logo}) ${-e[0] * scale}px ${-e[1] * scale}px/${scale}px ${scale}px no-repeat}
  h1{font-size:84px;font-weight:700;line-height:1;letter-spacing:-.02em}p{margin-top:24px;font-size:34px;line-height:1.3;font-weight:500;color:#DCE4F5}</style>
  <div class="mark"><i></i></div><div><h1>${brand.name}</h1><p>Train and flight tickets.<br>Shared bike and car rides.</p></div>`);
await page.evaluate(() => document.fonts.ready);
save('android/store/feature-1024x500.png', await page.screenshot());
await browser.close();
console.log(`${jobs.length + 1} pictures made`);
