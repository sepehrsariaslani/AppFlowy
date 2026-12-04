import { expect, test, type Locator, type Page } from '@playwright/test';

async function withinViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.y).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
}

test.beforeEach(async ({ page }) => {
  // The project defaults did not reach the page in CI. Set and verify the
  // browser preference before opening the fixture rather than skipping checks.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/playwright/support/design-system.fixture.html');
  await expect(page.getByTestId('fixture')).toBeVisible();
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
});

test('actual RTL keyboard tabs skip disabled items', async ({ page }) => {
  const first = page.getByRole('tab', { name: 'اول' });
  await first.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'آخر' })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toHaveText('صفحه آخر');
});

test('long dropdown scrolls with the keyboard and restores focus', async ({ page }, info) => {
  const trigger = page.getByRole('button', { name: 'منو' });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await withinViewport(page, menu);
  await page.keyboard.press('End');
  const last = page.getByRole('menuitem', { name: 'گزینه 39', exact: true });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  if (info.project.name.startsWith('mobile')) {
    expect((await last.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await info.attach('dropdown', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('selection')).toHaveText('39');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('popover and dialog fit the viewport and respect reduced motion', async ({ page }, info) => {
  const panelTrigger = page.getByRole('button', { name: 'پنل' });
  await panelTrigger.click();
  const panel = page.getByTestId('fixture-popover');
  await expect(panel).toBeVisible();
  await withinViewport(page, panel);
  await expect(panel).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(panelTrigger).toBeFocused();

  const dialogTrigger = page.getByRole('button', { name: 'پنجره' });
  await dialogTrigger.click();
  const dialog = page.getByRole('dialog', { name: 'تنظیمات' });
  const close = dialog.getByRole('button', { name: 'بستن', exact: true });
  await expect(dialog).toBeVisible();
  await withinViewport(page, dialog);
  if (info.project.name.startsWith('mobile')) {
    const box = (await close.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  await info.attach('dialog', { body: await page.screenshot(), contentType: 'image/png' });
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(dialogTrigger).toBeFocused();
});

test('progress semantics and reduced motion render using the actual stylesheet', async ({ page }) => {
  await expect(page.getByRole('progressbar', { name: 'پیشرفت' })).toHaveAttribute('aria-valuenow', '65');
  const spinner = page.getByRole('progressbar', { name: 'در حال بارگذاری' });
  await expect(spinner).not.toHaveAttribute('aria-valuenow', /.+/);
  await expect(spinner).toHaveCSS('animation-name', 'none');
});
