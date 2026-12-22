import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './playwright/workers',
  globalSetup: './playwright/workers/build-studio.ts',
  outputDir: './test-results/worker-admin',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:8003',
    launchOptions: process.env.WORKER_TEST_CHROMIUM ? { executablePath: process.env.WORKER_TEST_CHROMIUM } : {},
    screenshot: 'only-on-failure',
  },
});
