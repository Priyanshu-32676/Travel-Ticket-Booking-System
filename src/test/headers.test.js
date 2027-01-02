import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const toml = readFileSync('netlify.toml', 'utf8');
const policy = Object.fromEntries(/Content-Security-Policy = "([^"]+)"/.exec(toml)[1].split('; ').map((d) => { const [name, ...rest] = d.split(' '); return [name, rest.join(' ')]; }));

it('allows no script inside a page', () => {
  expect(policy['script-src']).not.toMatch(/unsafe|sha256|\*(?!\.razorpay)|data:|blob:|http:/);
  // One small file of our own runs before the page is drawn, for the light or dark theme. Everything else is a module; nothing is written into the page.
  const page = readFileSync('index.html', 'utf8').replace('<script src="/theme.js"></script>', '');
  expect(page).not.toMatch(/<script(?![^>]*type="module" src=)|\son\w+=/);
});

it('lets nobody frame the site, change its base address or send forms elsewhere', () => {
  expect([policy['frame-ancestors'], policy['base-uri'], policy['object-src'], policy['default-src']]).toEqual(["'none'", "'self'", "'none'", "'self'"]);
  expect(policy['form-action']).toBe("'self' https://*.razorpay.com");
  expect(toml).toMatch(/X-Content-Type-Options = "nosniff"/);
  expect(toml).toMatch(/Permissions-Policy = "camera=\(self\), geolocation=\(self\), microphone=\(\)/);
});

it('still lets through what the site needs: Supabase with its live line, Razorpay, the map and the check for robots', () => {
  expect(policy['connect-src']).toMatch(/https:\/\/\w+\.supabase\.co wss:\/\/\w+\.supabase\.co https:\/\/\*\.razorpay\.com/);
  expect(policy['connect-src']).toMatch(/ https:\/\/tiles\.openfreemap\.org$/); // the map of a running ride
  expect(policy['worker-src']).toBe("'self'");
  expect(policy['img-src']).toMatch(/blob: .*tile\.openstreetmap\.org/);
  expect(policy['frame-src']).toMatch(/supabase\.co https:\/\/\*\.razorpay\.com https:\/\/challenges\.cloudflare\.com$/);
  expect(policy['script-src']).toBe("'self' https://*.razorpay.com https://challenges.cloudflare.com");
});
