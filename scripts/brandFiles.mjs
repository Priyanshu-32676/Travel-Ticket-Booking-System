// Files of the website that carry the name: the manifest of the installed app, the link to the Android app, and the name in the plain files.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const readBrand = () => JSON.parse(readFileSync(resolve('brand.json'), 'utf8'));
export const withBrand = (text, b = readBrand()) => text.replaceAll('%BRAND_NAME%', b.name).replaceAll('%BRAND_COMPANY%', b.company).replaceAll('%BRAND_INK%', b.colours.ink);

export function manifest(b = readBrand()) {
  const icon = (src, sizes, purpose) => ({ src, sizes, type: 'image/png', purpose });
  const shortcut = (name, url) => ({ name, url, icons: [icon('/icon-192.png', '192x192', 'any')] });
  return {
    id: '/', name: b.android.name, short_name: b.name, description: b.description, lang: 'en-IN', categories: ['travel'], start_url: '/?from=app', scope: '/', display: 'standalone',
    background_color: b.colours.surface, theme_color: b.colours.ink,
    icons: [icon('/icon-192.png', '192x192', 'any'), icon('/icon-512.png', '512x512', 'any'), icon('/icon-maskable-512.png', '512x512', 'maskable')],
    shortcuts: [shortcut('Find a ride', '/customer/ridemate/find'), shortcut('Offer a ride', '/customer/ridemate/offer'), shortcut('Train or flight ticket', '/customer/bookings/new'), shortcut('My trips', '/customer/bookings')],
  };
}

// Tells Android that this website and the app belong together. Empty until the fingerprint of the signing key stands in brand.json.
export function assetLinks(b = readBrand()) {
  const { applicationId, certificates } = b.android;
  if (certificates.some((c) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(c))) throw new Error('brand.json: a certificate is a SHA-256 fingerprint like 1A:2B:... with 32 pairs');
  return certificates.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: applicationId, sha256_cert_fingerprints: certificates } }] : [];
}

const MADE = { 'manifest.webmanifest': [manifest, 'application/manifest+json'], '.well-known/assetlinks.json': [assetLinks, 'application/json'] };
export function brandFiles() {
  let out;
  return {
    name: 'brand-files',
    configResolved(config) { out = resolve(config.root, config.build.outDir); },
    transformIndexHtml: { order: 'pre', handler: (html) => withBrand(html) },
    generateBundle() { for (const [fileName, [make]] of Object.entries(MADE)) this.emitFile({ type: 'asset', fileName, source: JSON.stringify(make(), null, 2) }); },
    closeBundle() {
      for (const name of ['offline.html', 'sw.js']) { const file = join(out, name); if (existsSync(file)) writeFileSync(file, withBrand(readFileSync(file, 'utf8'))); }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const made = MADE[req.url.slice(1).split('?')[0]];
        if (!made) { next(); return; }
        res.setHeader('Content-Type', made[1]); res.end(JSON.stringify(made[0]()));
      });
    },
  };
}
