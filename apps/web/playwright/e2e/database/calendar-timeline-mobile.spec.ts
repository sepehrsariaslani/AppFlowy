import { devices, expect, test, type Page } from '@playwright/test';

import { signInTestUser } from '../../support/auth-utils';
import { calendarDraftEditor } from '../../support/calendar-placeholder-helpers';
import { AddPageSelectors, CalendarSelectors, DatabaseViewSelectors, SidebarSelectors, TimelineSelectors } from '../../support/selectors';
import { grantTestProSubscription, mockProSubscription } from '../../support/subscription-test-helpers';
import { generateRandomEmail, installRuntimeTestConfig } from '../../support/test-config';
import { createCalendarEvent } from '../../support/timeline-test-helpers';

async function selectMobileView(page: Page, tabId: string) {
  await page.getByTestId('database-view-pill').tap();
  await page.locator(`[data-item-id="${tabId.replace(/^view-tab-/, '')}"]`).tap();
}

test('calendar and timeline render on a phone and survive reload', async ({ browser, page, request }) => {
  test.setTimeout(600_000);
  await installRuntimeTestConfig(page.context());
  await page.context().addInitScript(() => { (window as Window & { Cypress?: boolean }).Cypress = true; });
  await mockProSubscription(page);
  await page.goto('/login');
  await signInTestUser(page, request, generateRandomEmail());
  await expect(SidebarSelectors.pageHeader(page)).toBeVisible({ timeout: 240_000 });
  grantTestProSubscription(page);
  await AddPageSelectors.inlineAddButton(page).first().click({ force: true });
  await page.locator('[role="menuitem"]').filter({ hasText: /^(Calendar|تقویم)$/i }).click();
  await expect(CalendarSelectors.calendarContainer(page).first()).toBeVisible({ timeout: 60_000 });
  await createCalendarEvent(page, 0, 'Design review');
  const calendarTab = await DatabaseViewSelectors.activeViewTab(page).getAttribute('data-testid');

  await DatabaseViewSelectors.addViewButton(page).click();
  await TimelineSelectors.addViewOption(page).click();
  await expect(TimelineSelectors.view(page)).toBeVisible({ timeout: 60_000 });
  await expect(TimelineSelectors.bars(page)).toHaveCount(1, { timeout: 60_000 });
  const timelineTab = await DatabaseViewSelectors.activeViewTab(page).getAttribute('data-testid');

  if (!calendarTab || !timelineTab) throw new Error('Database view tabs are missing');
  const context = await browser.newContext({ ...devices['Pixel 7'], storageState: await page.context().storageState() });
  const mobile = await context.newPage();
  const errors: string[] = [];

  mobile.on('pageerror', (error) => errors.push(error.message));
  try {
    await installRuntimeTestConfig(context);
    await mockProSubscription(mobile);
    await mobile.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await selectMobileView(mobile, calendarTab);
    await expect(mobile.locator('.fc-daygrid')).toBeVisible({ timeout: 30_000 });
    const emptyDay = mobile.locator('.fc-daygrid-day:not(.fc-day-other):not(:has(.fc-event)) .fc-daygrid-day-frame').nth(3);

    await emptyDay.tap({ position: { x: 3, y: 3 } });
    await expect(calendarDraftEditor(mobile)).toBeVisible();
    await mobile.keyboard.press('Escape');
    await selectMobileView(mobile, timelineTab);
    await expect(mobile.getByTestId('timeline-view')).toBeVisible({ timeout: 30_000 });
    await expect(mobile.locator('[data-testid^="timeline-bar-"]')).toHaveCount(1);
    await mobile.reload({ waitUntil: 'domcontentloaded' });
    await expect(mobile.getByTestId('timeline-view')).toBeVisible({ timeout: 30_000 });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
