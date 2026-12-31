import { defineConfig } from '@playwright/test';

const PORT = 5175;
// The browser tests never reach a real backend: e2e/support/ridemate.js answers for this made-up address.
process.env.VITE_SUPABASE_URL ||= 'https://sample-project.supabase.co';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || `http://localhost:${PORT}`,
    ...(process.env.CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } } : { channel: 'chrome' }),
    headless: true,
    serviceWorkers: 'block',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: 'sample', VITE_RIDEMATE_ENABLED: 'true' },
  },
});
