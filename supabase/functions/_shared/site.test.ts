import { siteFrom, SITE, FIRST_SITE } from './site.ts';
import { originAllowed } from './geo.ts';

const equal = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`${a} is not ${b}`); };

Deno.test('the address of the website: only a full https address counts', () => {
  equal(siteFrom('https://www.example.in/some/path'), 'https://www.example.in');
  for (const bad of [undefined, null, '', 'example.in', 'http://example.in', 'javascript:alert(1)', 'https://localhost', FIRST_SITE, `${FIRST_SITE}/`]) equal(siteFrom(bad), SITE);
});

Deno.test('an own domain may ask for maps beside our own, a lookalike may not', () => {
  const site = 'https://www.example.in';
  equal(originAllowed(site), false);
  equal(originAllowed(site, site), true);
  equal(originAllowed(SITE, site), true);
  equal(originAllowed('https://www.example.in.evil.com', site), false);
});
