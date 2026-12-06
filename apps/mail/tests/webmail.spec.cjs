const { test, expect } = require('../../web/node_modules/@playwright/test');

test('login and open the real compose form without sending mail', async ({ page }) => {
  const email = process.env.HAMBAFT_MAIL_TEST_USER;
  const password = process.env.HAMBAFT_MAIL_TEST_PASSWORD;
  test.skip(!email || !password, 'Set test mailbox credentials explicitly.');

  await page.goto('/');
  await expect(page.locator('input[name="_user"]')).toBeVisible();
  await page.locator('input[name="_user"]').fill(email);
  await page.locator('input[name="_pass"]').fill(password);
  await page.locator('button[type="submit"], input[type="submit"]').first().click();
  await page.waitForFunction(() => window.rcmail && window.rcmail.commands && window.rcmail.commands.compose && !window.rcmail.busy);
  await page.locator('a.compose:visible').first().click();
  await expect(page.locator('#compose-subject')).toBeVisible();
  await expect(page.locator('textarea[name="_message"]')).toBeVisible();
  expect(new URL(page.url()).origin).toBe(new URL(test.info().project.use.baseURL).origin);
});
