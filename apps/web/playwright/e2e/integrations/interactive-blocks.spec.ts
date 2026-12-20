import { expect, Page } from '@playwright/test';

import { fixtureHTML, test } from '../../support/interactive-server';

const fixturePath = '/app/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002';
const snapshot = (page: Page) => page.getByTestId('interactive-snapshot');

async function insert(page: Page, query: string, key: string) {
  await page.getByTestId('editor-content').click();
  await page.keyboard.type('/' + query);
  await page.getByTestId('slash-menu-' + key).click();
}

test.beforeEach(async ({ page, interactiveURL }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(`**${fixturePath}*`, route => route.fulfill({ contentType: 'text/html', body: fixtureHTML() }));
  await page.goto(new URL(fixturePath, interactiveURL).href, { waitUntil: 'commit', timeout: 120_000 });
  try { await expect(snapshot(page)).toHaveAttribute('data-ready', 'true', { timeout: 120_000 }); }
  catch (error) { throw new Error(`${String(error)}\nBrowser errors ${errors.join('\n')}`); }
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('data-dark-mode', testInfo.project.name === 'dark' ? 'true' : 'false');
});

test('tabs retain their content and names after reload', async ({ page }) => {
  await insert(page, 'tabs', 'tabsBlock');
  const tabs = page.getByRole('tablist', { name: 'تب‌ها' });
  await expect(tabs.getByRole('tab')).toHaveCount(2);
  await page.getByRole('button', { name: 'افزودن تب' }).click();
  await expect(tabs.getByRole('tab')).toHaveCount(3);
  await page.getByRole('button', { name: 'تغییر نام' }).click();
  await page.getByRole('textbox', { name: 'نام تب' }).fill('گزارش فروش');
  await page.getByRole('button', { name: 'ذخیره' }).click();
  await expect(tabs.getByRole('tab', { name: 'گزارش فروش' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tabpanel', { name: 'گزارش فروش' }).locator('[data-block-type="paragraph"]').click();
  await page.keyboard.insertText('محتوای تب');
  await expect(snapshot(page)).toContainText('محتوای تب');
  await page.reload();
  await expect(snapshot(page)).toHaveAttribute('data-ready', 'true');
  await tabs.getByRole('tab', { name: 'گزارش فروش' }).click();
  await expect(page.getByRole('tabpanel', { name: 'گزارش فروش' })).toContainText('محتوای تب');
  await page.getByRole('checkbox', { name: 'فقط خواندنی' }).check();
  await expect(page.getByRole('button', { name: 'افزودن تب' })).toHaveCount(0);
});

test('HTML code previews in a sandbox and survives reload', async ({ page }) => {
  await insert(page, 'html', 'htmlEmbed');
  await page.getByRole('button', { name: 'افزودن HTML' }).click();
  await page.getByRole('button', { name: 'کد HTML' }).click();
  await page.getByRole('textbox', { name: 'کد HTML' }).fill('<html><body><h1>سلام HTML</h1></body></html>');
  await page.getByRole('button', { name: 'پیش‌نمایش' }).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'سلام HTML' })).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  await page.getByRole('button', { name: 'ذخیره' }).click();
  await page.reload();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'سلام HTML' })).toBeVisible();
});

test('a configured button inserts real blocks', async ({ page }) => {
  await insert(page, 'button', 'templateButton');
  await page.getByRole('button', { name: 'دکمه جدید' }).click();
  await page.getByRole('button', { name: 'افزودن بلوک‌ها' }).click();
  await page.getByRole('textbox', { name: 'محتوا با قالب Markdown' }).fill('متن آزمایشی');
  await page.getByRole('button', { name: 'ذخیره' }).click();
  await page.getByRole('button', { name: 'دکمه جدید' }).click();
  await expect(snapshot(page)).toContainText('متن آزمایشی');
});

test('moves page content out of and back into a tab', async ({ page }) => {
  await insert(page, 'tabs', 'tabsBlock');
  await page.getByRole('tabpanel').locator('[data-block-type="paragraph"]').click();
  await page.keyboard.insertText('متن آزمون تب');
  await page.getByRole('button', { name: 'تنظیمات تب' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByText('انتقال محتوای این تب به بعد از تب‌ها', { exact: true }).click();
  await expect(page.getByRole('tabpanel')).not.toContainText('متن آزمون تب');
  await page.getByRole('button', { name: 'تنظیمات تب' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByText('انتقال بلوک‌های بعد از تب‌ها به این تب', { exact: true }).click();
  await page.reload();
  await expect(page.getByRole('tabpanel')).toContainText('متن آزمون تب');
});

test('button variables and insertion position survive reload', async ({ page }) => {
  await insert(page, 'button', 'templateButton');
  await page.getByRole('button', { name: 'دکمه جدید' }).click();
  await page.getByRole('button', { name: 'تعریف متغیر' }).click();
  await page.getByRole('textbox', { name: 'نام متغیر' }).fill('greeting');
  await page.getByRole('textbox', { name: 'مقدار' }).fill('سلام');
  await page.getByRole('button', { name: 'افزودن بلوک‌ها' }).click();
  await page.getByLabel('محل درج').selectOption('top');
  const content = page.getByRole('textbox', { name: 'محتوا با قالب Markdown' });
  await content.fill('پیام ');
  await page.getByLabel('درج مقدار').last().selectOption('greeting');
  await expect(content).toHaveValue('پیام {{greeting}}');
  await page.getByRole('button', { name: 'ذخیره' }).click();
  await page.getByRole('button', { name: 'دکمه جدید' }).click();
  await expect(snapshot(page)).toContainText('پیام سلام');
  await page.reload();
  await expect(snapshot(page)).toHaveAttribute('data-ready', 'true');
  await expect(snapshot(page)).toContainText('پیام سلام');
});
