import { defineConfig } from '@playwright/test';

const PORT = 5175;
// BROWSER=firefox or BROWSER=webkit (the engine of Safari) runs the same tests there; without it, Chrome.
const other = ['firefox', 'webkit'].includes(process.env.BROWSER) ? process.env.BROWSER : '';
// The browser tests never reach a real backend: e2e/support/ridemate.js answers for this made-up address.
process.env.VITE_SUPABASE_URL ||= 'https://sample-project.supabase.co';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${PORT}`,
    ...(other ? { browserName: other } : process.env.CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } } : { channel: 'chrome' }),
    headless: true,
    serviceWorkers: 'block',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    // The built website with the headers of the real one, so that a page the security policy would break fails here.
    command: `npx vite build --logLevel error && npx vite preview --port ${PORT} --strictPort`,
    timeout: 120000,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: 'sample', VITE_RIDEMATE_ENABLED: 'true' },
  },
});
