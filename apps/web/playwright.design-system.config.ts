import { defineConfig, devices } from '@playwright/test';

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 768 } };
const mobile = {
  ...devices['Desktop Chrome'],
  viewport: { width: 320, height: 720 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
};

export default defineConfig({
  testDir: './playwright/design-system',
  outputDir: './test-results/design-system',
  forbidOnly: !!process.env.CI,
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'desktop-light', use: { ...desktop, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { ...desktop, colorScheme: 'dark' } },
    { name: 'mobile-light', use: { ...mobile, colorScheme: 'light' } },
    { name: 'mobile-dark', use: { ...mobile, colorScheme: 'dark' } },
  ],
  webServer: {
    command: 'pnpm exec vite --mode test --host 127.0.0.1 --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178/playwright/support/design-system.fixture.html',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
