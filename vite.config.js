import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { usedCss } from './scripts/usedCss.mjs';
import { brandFiles } from './scripts/brandFiles.mjs';

// `vite preview` answers with the same security headers as the real website, so that the browser tests notice what they would block.
function siteHeaders(backend) {
  const all = {};
  for (const [, name, value] of readFileSync('netlify.toml', 'utf8').matchAll(/^ {4}([A-Z][A-Za-z-]+) = "(.*)"$/gm)) if (!['Cache-Control', 'X-Robots-Tag'].includes(name)) all[name] = value;
  if (backend) {
    const { protocol, host } = new URL(backend);
    all['Content-Security-Policy'] = all['Content-Security-Policy'].replaceAll('https://fzrmbcinmqgiwwjirnax.supabase.co', `${protocol}//${host}`)
      .replaceAll('wss://fzrmbcinmqgiwwjirnax.supabase.co', `${protocol === 'https:' ? 'wss' : 'ws'}://${host}`).replace('; upgrade-insecure-requests', '');
  }
  return all;
}

// Netlify tells the address of the website (URL is the main domain, also a new one).
process.env.VITE_SITE_URL ||= process.env.URL || '';

// The public pages are written as finished HTML with their own title and preview, plus sitemap.xml and robots.txt.
// app.html stays empty: it is the start of every other page (netlify.toml).
const MADE_OF = { '/services': ['ServicesPage'], '/bus': ['BusPage'], '/about': ['AboutPage'], '/contact': ['ContactPage'], '/ridemate': ['RideMateLandingPage', 'RideMateLayout'] };
function finishedPages() {
  let out;
  const files = {}; // per page: the program files it needs besides the main one
  return {
    name: 'finished-pages',
    configResolved(config) { out = resolve(config.root, config.build.outDir); },
    generateBundle(_, bundle) {
      const all = Object.values(bundle);
      const entry = all.find((f) => f.isEntry);
      for (const [path, names] of Object.entries(MADE_OF)) {
        const needed = new Set();
        const add = (name) => { if (name === entry?.fileName || entry?.imports.includes(name) || needed.has(name)) return; needed.add(name); bundle[name].imports.forEach(add); };
        names.forEach((n) => { const chunk = all.find((f) => f.facadeModuleId?.endsWith(`/${n}.jsx`)); if (chunk) add(chunk.fileName); });
        files[path] = [...needed];
      }
    },
    async closeBundle() {
      const index = join(out, 'index.html');
      if (!existsSync(index)) return; // the build itself has failed
      const work = resolve(`node_modules/.finished-pages-${process.pid}`);
      await build({ configFile: false, plugins: [react()], logLevel: 'error', define: { 'import.meta.env.VITE_SUPABASE_URL': '""' }, build: { ssr: 'src/prerender.jsx', outDir: work, emptyOutDir: true, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'pages.mjs' } } } });
      const { finishedPages: pages, sitemap, robots } = await import(pathToFileURL(join(work, 'pages.mjs')));
      const shell = readFileSync(index, 'utf8');
      const parts = /<!-- head -->[\s\S]*<!-- \/head -->/;
      writeFileSync(join(out, 'app.html'), shell);
      for (const { path, head, body } of await pages()) {
        for (const [, file] of body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) if (!existsSync(join(out, file))) throw new Error(`finished-pages: ${path} asks for ${file}, which the build did not make`);
        let html = shell.replace(parts, () => head);
        if (body) {
          if (MADE_OF[path] && !files[path]?.length) throw new Error(`finished-pages: the files of ${path} were renamed`);
          html = html.replace('</head>', () => `${(files[path] ?? []).map((f) => `  <link rel="modulepreload" crossorigin href="/${f}">\n  `).join('')}</head>`);
          // What the page looks like stands in the page. The program and the whole stylesheet come after it and do not hold up the first picture.
          const [link, file] = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/.exec(html);
          html = html.replace(link, () => `<style>${usedCss(readFileSync(join(out, file), 'utf8'), body)}</style>`)
            .replace(/<script type="module"|<link rel="modulepreload"/g, '$& fetchpriority="low"')
            .replace(/<div id="root">[\s\S]*?<\/div>/, () => `<div id="root" class="still">${body}</div>`)
            .replace('</body>', () => `  ${link}\n  </body>`);
        }
        mkdirSync(join(out, path, '..'), { recursive: true });
        writeFileSync(join(out, path === '/' ? 'index.html' : `${path.slice(1)}.html`), html);
      }
      writeFileSync(join(out, 'sitemap.xml'), sitemap());
      writeFileSync(join(out, 'robots.txt'), robots());
      rmSync(work, { recursive: true, force: true });
    },
    // The real server gives app.html for every address without a file; the preview does the same.
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url, 'http://x').pathname.replace(/(.)\/+$/, '$1');
        if (path !== '/' && !/\.\w+$/.test(path)) req.url = existsSync(join(out, `${path.slice(1)}.html`)) ? `${path}.html` : '/app.html';
        next();
      });
    },
  };
}

// Every RideMate page needs these. Together they are one request in place of about 35 small ones.
const SHARED = /\/src\/(components\/ridemate\/(ui|rideContext|RideMateLayout|RideMateArtwork|RideSearchForm|RideLocationSelector)|services\/(rideRpc|rideService|rideBookingService|rideVehicleService|locationService)|utils\/(rideFormat|rideSearch|rideOffer))\.jsx?$/;
function manualChunks(id) {
  if (id.includes('/lucide-react/')) return 'icons';
  return SHARED.test(id) ? 'ridemate' : undefined;
}

export default defineConfig(({ mode }) => ({
  preview: { headers: siteHeaders(process.env.VITE_SUPABASE_URL || loadEnv(mode, process.cwd()).VITE_SUPABASE_URL) },
  plugins: [react(), brandFiles(), finishedPages()],
  build: { rollupOptions: { output: { onlyExplicitManualChunks: true, manualChunks } } },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    setupFiles: './src/test/setup.js',
  },
}));
