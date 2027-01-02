import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import brand from '../../brand.json';
import { BRAND, COMPANY } from '../config/brand';
import * as mail from '../../supabase/functions/_shared/brand';
import { assetLinks, manifest, withBrand } from '../../scripts/brandFiles.mjs';

describe('the name of the service stands in one file', () => {
  it('is the same on the website, in e-mails and receipts, and in the app', () => {
    expect([BRAND, COMPANY]).toEqual([brand.name, brand.company]);
    expect([mail.BRAND, mail.COMPANY, mail.FORMERLY]).toEqual([brand.name, brand.company, brand.formerly]);
    expect([mail.TAGLINE, mail.SUPPORT_EMAIL, mail.DOMAIN]).toEqual([brand.tagline, brand.supportEmail, brand.domain]);
    expect(manifest()).toMatchObject({ id: '/', name: brand.android.name, short_name: brand.name, theme_color: brand.colours.ink });
    for (const { src } of manifest().icons) expect(existsSync(`public${src}`), src).toBe(true);
    expect(withBrand('%BRAND_NAME%|%BRAND_COMPANY%')).toBe(`${brand.name}|${brand.company}`);
  });
  // The policy texts keep the name: a change there is a new version that every member has to accept (docs/REBRANDING.md).
  it('is not written by hand in a page or an Edge Function', () => {
    const files = execSync('git ls-files -co --exclude-standard src supabase/functions index.html public').toString().trim().split('\n')
      .filter((f) => /\.(jsx?|ts|html)$/.test(f) && !/\/test\/|src\/content\/|\.test\.|_shared\/brand\.ts$/.test(f) && existsSync(f));
    const found = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => (l.includes(brand.name) || l.includes('YatraSetu')) && !l.trim().startsWith('//')).map((l) => `${f}: ${l.trim()}`));
    expect(found).toEqual([]);
  });
  it('leads nobody to the first address or to a computer of a developer', () => {
    const files = execSync('git ls-files -co --exclude-standard src supabase/functions scripts index.html public android').toString().trim().split('\n')
      .filter((f) => /\.(jsx?|mjs|ts|html|kts|xml|md)$/.test(f) && !/\/test\/|\.test\./.test(f) && existsSync(f));
    const found = files.filter((f) => /netlify\.app|localhost:\d/.test(readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')));
    // site.ts knows the first address only to refuse it; the other script takes pictures of a local preview.
    expect(found.sort()).toEqual(['scripts/storeScreens.mjs', 'supabase/functions/_shared/site.ts']);
    const rules = readFileSync('netlify.toml', 'utf8').split('[[redirects]]').slice(1).map((r) => Object.fromEntries([...r.split('\n[[')[0].matchAll(/^ {2}(\w+) = "?([^"\n]+)"?$/gm)].map((m) => m.slice(1))));
    expect(rules[1]).toEqual({ from: 'https://yatrasetu-travels.netlify.app/*', to: `https://${brand.domain}/:splat`, status: '301', force: 'true' });
  });
  it('says under which name an earlier receipt was issued', () => {
    expect(mail.issuerOn('2026-12-31T10:00:00Z')).toBe('YatraSetu Travels (now Yaarido)');
    expect(mail.issuerOn('2026-12-31T23:33:01Z')).toBe('Yaarido'); // already 2027 in India, and the file says Yaarido
    expect(mail.issuerOn('2027-01-02T10:00:00Z')).toBe('Yaarido');
  });
  it('links the Android app only with a complete fingerprint', () => {
    const print = Array(32).fill('AB').join(':');
    const made = (certificates) => assetLinks({ ...brand, android: { ...brand.android, certificates } });
    expect(made([])).toEqual([]);
    expect(made([print])[0].target).toEqual({ namespace: 'android_app', package_name: brand.android.applicationId, sha256_cert_fingerprints: [print] });
    expect(() => made(['AB:CD'])).toThrow(/fingerprint/);
  });
});
