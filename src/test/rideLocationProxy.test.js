// @vitest-environment node
import { it, expect, vi, afterEach } from 'vitest';
import handler from '../../netlify/functions/ride-location.mjs';

const call = payload => handler(new Request('https://example.org/', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
}));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('rejects invalid points and unknown operations before using credits', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect((await call({ action: 'reverse', points: [91, 0] })).status).toBe(400);
  expect((await call({ action: 'unknown' })).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it('uses server credentials and omits provider diagnostics', async () => {
  vi.stubEnv('GEOAPIFY_API_KEY', 'fixture');
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ features: [], debug: 'fixture' }))
    .mockResolvedValueOnce(new Response('fixture', { status: 429 }));
  vi.stubGlobal('fetch', fetch);
  const res = await call({ action: 'autocomplete', text: 'New Delhi' });
  expect(await res.json()).toEqual({ features: [] });
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('apiKey')).toBe('fixture');
  const limited = await call({ action: 'route', points: [[16,80],[17,80]] });
  expect(limited.status).toBe(429);
  expect(await limited.text()).toBe('');
});
