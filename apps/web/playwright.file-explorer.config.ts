import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './playwright/file-explorer',
  timeout: 480_000,
  expect: { timeout: 90_000 },
  use: {
    baseURL: 'http://127.0.0.1:4175',
    actionTimeout: 90_000,
    viewport: { width: 1280, height: 800 },
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ['--no-sandbox'] }
      : undefined,
  },
  webServer: {
    command: './node_modules/.bin/vite --config playwright/file-explorer/vite-host.config.ts --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175/astryx-file-explorer/index.html',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
