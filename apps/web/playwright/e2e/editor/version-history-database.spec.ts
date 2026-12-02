import { test, expect } from '@playwright/test';

import { signInWithPasswordViaUi } from '../../support/auth-flow-helpers';
import {
  HeaderSelectors,
  VersionHistorySelectors,
  DatabaseGridSelectors,
  RevertedDialogSelectors,
} from '../../support/selectors';
import { testLog } from '../../support/test-helpers';

/** Historical document snapshots must not display live embedded database rows. */

// Seeded account + page. Overridable via env so CI can point at its own fixture.
const SEEDED_USER_EMAIL = process.env.SEEDED_USER_EMAIL || 'nathan@appflowy.io';
const SEEDED_USER_PASSWORD = process.env.SEEDED_USER_PASSWORD || 'AppFlowy!@123';
const SEEDED_WORKSPACE_ID = process.env.SEEDED_WORKSPACE_ID || '997c87ed-1667-4a62-8c0a-a74ee1aadb4b';
const SEEDED_VIEW_ID = process.env.SEEDED_VIEW_ID || 'da539c35-a852-434c-88a9-52fc086c1551';

test.describe('Version History — embedded database', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', () => {
      // Suppress uncaught exceptions from unrelated app code
    });

    await page.setViewportSize({ width: 1440, height: 960 });

    testLog.step(1, `Sign in as seeded user (${SEEDED_USER_EMAIL})`);
    await signInWithPasswordViaUi(page, SEEDED_USER_EMAIL, SEEDED_USER_PASSWORD);
  });

  test('shows an explicit placeholder without loading live rows', async ({ page }) => {
    testLog.step(2, 'Open the seeded page that embeds a database');
    await page.goto(`/app/${SEEDED_WORKSPACE_ID}/${SEEDED_VIEW_ID}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page).toHaveURL(new RegExp(`/app/${SEEDED_WORKSPACE_ID}/${SEEDED_VIEW_ID}`), {
      timeout: 30000,
    });

    // This shared fixture may have a pending restore notification from another
    // test client. Dismiss it and reload so this scenario starts from the
    // restored document instead of a pre-restore local cache.
    const revertedDialog = RevertedDialogSelectors.dialog(page);
    const hasRevertedDialog = await revertedDialog
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);

    if (hasRevertedDialog) {
      await RevertedDialogSelectors.confirmButton(page).click();
      await page.reload({ waitUntil: 'domcontentloaded' });
    }

    // Confirm the page itself loaded with its embedded database (baseline).
    await expect(DatabaseGridSelectors.grid(page).first()).toBeVisible({ timeout: 30000 });

    testLog.step(3, 'Open the "More actions" menu and click Version history');
    await expect(HeaderSelectors.moreActionsButton(page)).toBeVisible({ timeout: 15000 });
    await HeaderSelectors.moreActionsButton(page).click();

    await expect(VersionHistorySelectors.menuItem(page)).toBeVisible({ timeout: 10000 });
    await VersionHistorySelectors.menuItem(page).click();

    testLog.step(4, 'Wait for the version-history modal and a selected version');
    const modal = VersionHistorySelectors.modal(page);
    await expect(modal).toBeVisible({ timeout: 15000 });
    // At least one version must exist for a preview to render.
    await expect(VersionHistorySelectors.items(page).first()).toBeVisible({ timeout: 15000 });

    await expect(modal.getByTestId('historical-external-block').first()).toBeVisible({ timeout: 30000 });
    await expect(modal.getByTestId('database-grid')).toHaveCount(0);
    await expect(VersionHistorySelectors.restoreButton(page)).toBeDisabled();

    testLog.step(7, 'Close the version-history modal');
    await VersionHistorySelectors.closeButton(page).click();
    await expect(modal).not.toBeVisible({ timeout: 10000 });
  });
});
