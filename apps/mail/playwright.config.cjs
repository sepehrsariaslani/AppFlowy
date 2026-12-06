const { defineConfig, devices } = require('../web/node_modules/@playwright/test');
module.exports = defineConfig({
  testDir: './tests', timeout: 60000, workers: 1,
  use: {
    baseURL: process.env.HAMBAFT_MAIL_TEST_URL || 'https://mail.hambaft.ir',
    launchOptions: process.env.HAMBAFT_CHROMIUM_PATH ? { executablePath: process.env.HAMBAFT_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
});
