import { defineConfig, devices } from '@playwright/test';

import base from './playwright.integrations.config';

export default defineConfig({
  ...base, testIgnore: [], testMatch: '**/interactive-blocks.spec.ts', workers: 1, timeout: 360_000,
  projects: ['light', 'dark'].map(colorScheme => ({
    name: colorScheme, use: { ...devices['Desktop Chrome'], colorScheme: colorScheme as 'light' | 'dark',
      launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } },
  })),
});
