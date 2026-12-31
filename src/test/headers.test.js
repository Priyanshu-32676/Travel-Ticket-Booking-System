import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EARLY_SCRIPT } from '../utils/earlyScript';

const toml = readFileSync('netlify.toml', 'utf8');
const policy = Object.fromEntries(/Content-Security-Policy = "([^"]+)"/.exec(toml)[1].split('; ').map((d) => { const [name, ...rest] = d.split(' '); return [name, rest.join(' ')]; }));

it('allows the one script inside the page, and no other', () => {
  expect(policy['script-src']).toContain(`'sha256-${createHash('sha256').update(EARLY_SCRIPT).digest('base64')}'`);
  expect(policy['script-src']).not.toMatch(/unsafe|\*(?!\.razorpay)|data:|blob:|http:/);
  expect(readFileSync('index.html', 'utf8')).not.toMatch(/<script(?![^>]*type="module" src=)|\son\w+=/);
});

it('lets nobody frame the site, change its base address or send forms elsewhere', () => {
  expect([policy['frame-ancestors'], policy['base-uri'], policy['object-src'], policy['default-src']]).toEqual(["'none'", "'self'", "'none'", "'self'"]);
  expect(policy['form-action']).toBe("'self' https://*.razorpay.com");
  expect(toml).toMatch(/X-Content-Type-Options = "nosniff"/);
  expect(toml).toMatch(/Permissions-Policy = "camera=\(self\), geolocation=\(self\), microphone=\(\)/);
});

it('still lets through what the site needs: Supabase with its live line, Razorpay and the map', () => {
  expect(policy['connect-src']).toMatch(/https:\/\/\w+\.supabase\.co wss:\/\/\w+\.supabase\.co https:\/\/\*\.razorpay\.com/);
  expect(policy['img-src']).toMatch(/blob: .*tile\.openstreetmap\.org/);
  expect(policy['frame-src']).toMatch(/supabase\.co https:\/\/\*\.razorpay\.com/);
});
