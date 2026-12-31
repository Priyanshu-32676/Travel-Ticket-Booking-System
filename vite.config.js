import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { HERO_SIZES } from './src/utils/rideHeroSizes.js';

// /ridemate is a page of its own. Without this the browser learns only after the main script which files the page needs.
// The list is written into index.html during the build, because the file names change with every build.
function earlyRideMate() {
  return {
    name: 'early-ridemate',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html; // the development server
        const files = Object.values(bundle);
        const page = files.find((f) => f.facadeModuleId?.endsWith('/RideMateLandingPage.jsx'));
        const entry = files.find((f) => f.isEntry);
        const asset = (name) => files.find((f) => f.type === 'asset' && f.names?.includes(name))?.fileName;
        const [small, large] = [asset('ridemate-hero-small.webp'), asset('ridemate-hero.webp')];
        if (!page || !entry || !small || !large) throw new Error('early-ridemate: the landing page or its picture was renamed');
        const needed = new Set();
        const add = (name) => { if (name === entry.fileName || entry.imports.includes(name) || needed.has(name)) return; needed.add(name); bundle[name].imports.forEach(add); };
        add(page.fileName);
        const links = [{ rel: 'preload', as: 'image', imageSrcset: `/${small} 640w, /${large} 1120w`, imageSizes: HERO_SIZES, fetchPriority: 'high' }, ...[...needed].map((n) => ({ rel: 'modulepreload', href: `/${n}` }))];
        return html.replace('</head>', `  <script>if(/^\\/ridemate\\/?$/.test(location.pathname))${JSON.stringify(links)}.forEach(function(l){document.head.appendChild(Object.assign(document.createElement('link'),l))})</script>\n  </head>`);
      },
    },
  };
}

// Every RideMate page needs these. Together they are one request in place of about 35 small ones.
const SHARED = /\/src\/(components\/ridemate\/(ui|rideContext|RideMateLayout|RideMateArtwork|RideSearchForm|RideLocationSelector)|services\/(rideRpc|rideService|rideBookingService|rideVehicleService|geoapifyService)|utils\/(rideFormat|rideSearch|rideOffer|rideHero|rideHeroSizes))\.jsx?$/;
function manualChunks(id) {
  if (id.includes('/lucide-react/')) return 'icons';
  return SHARED.test(id) ? 'ridemate' : undefined;
}

export default defineConfig({
  plugins: [react(), earlyRideMate()],
  build: { rollupOptions: { output: { onlyExplicitManualChunks: true, manualChunks } } },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    setupFiles: './src/test/setup.js',
  },
});
