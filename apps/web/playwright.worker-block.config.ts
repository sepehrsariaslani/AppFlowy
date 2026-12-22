import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'./playwright/workers', testMatch:'custom-block-builder.spec.ts', workers:1, timeout:180000,
  expect:{timeout:90000}, use:{...devices['Desktop Chrome'],baseURL:'http://127.0.0.1:8003',
    launchOptions:process.env.WORKER_TEST_CHROMIUM ? {executablePath:process.env.WORKER_TEST_CHROMIUM} : {}},
});
