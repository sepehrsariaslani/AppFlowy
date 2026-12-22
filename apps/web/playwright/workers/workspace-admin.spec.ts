import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

type Language = 'fa' | 'en';
const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';

async function openAdmin(page: Page, language: Language, mode: 'light' | 'dark', denied = false) {
  const messages = JSON.parse(readFileSync(resolve(process.cwd(), `src/@types/translations/${language}.json`), 'utf8')) as {
    workerPlatform: Record<string, string>; workerAdmin: Record<string, string>;
    workerHistory: Record<string, string>; workerSettings: Record<string, string>; workerCreation: Record<string, string>;
  };
  const adminLabels = { ...messages.workerAdmin,
    ...Object.fromEntries(['running','completed','uncertain','rate_limited','unknown','worker','status'].map(key => [key, messages.workerHistory[key]])),
    ...Object.fromEntries(['active','paused','jobError','manage'].map(key => [key, messages.workerSettings[key]])),
  };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8003') return route.abort();
    if (url.pathname === '/worker-admin-test-host') return route.fulfill({
      contentType:'text/html', body:'<!doctype html><html><body></body></html>',
    });
    if (/^\/worker-studio\/(?:index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(url.pathname) ||
        /^\/fonts\/peyda\/[a-zA-Z0-9_.-]+$/.test(url.pathname))
      return route.fulfill({ path:resolve(process.cwd(), 'public', '.' + url.pathname) });
    return route.abort();
  });
  await page.goto('/worker-admin-test-host');
  await page.evaluate(({ language, mode, denied, labels, adminLabels, creationLabels, first, second }) => {
    const frame = document.createElement('iframe');
    frame.title = 'Worker administration test';
    frame.style.cssText = 'width:100%;height:95vh;border:0';
    let blocked = false, released = false, enabled = true, restricted = false, revision = 0;
    let userIds: string[] = [];
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
      const data = event.data;
      if (data?.type === 'worker-studio-ready') {
        frame.contentWindow?.postMessage({ type:'worker-studio-init', language, mode, labels, adminLabels, creationLabels, workspaceAdmin:true }, location.origin);
      }
      if (data?.type !== 'worker-studio-request') return;
      let result: unknown;
      if (denied) {
        frame.contentWindow?.postMessage({ type:'worker-studio-response', id:data.id, error:'access_denied' }, location.origin);
        return;
      }
      if (data.operation === 'adminSummary') result = {
        enabled,
        definitions:[{ kind:'sync', count:2, shared:1 }], runs:[{ status:'completed', count:4, calls:8 },
          { status:'rate_limited', count:1, calls:0 }],
        jobs:{ enabled:blocked ? 0 : 1, paused:blocked ? 2 : 1 },
      };
      if (data.operation === 'adminJobs') result = data.value?.before ? {
        jobs:[{ id:second, kind:'webhook', enabled:false, admin_paused:!released, has_error:false, worker_name:null }], next:null,
      } : {
        jobs:[{ id:first, kind:'schedule', enabled:!blocked, admin_paused:blocked, has_error:false,
          next_at:'2026-12-22T10:00:00Z', worker_name:'Tasks' }], next:first,
      };
      if (data.operation === 'adminChange') {
        document.body.dataset.lastAction = data.value.action;
        if (data.value.id === first) blocked = data.value.action === 'pause';
        if (data.value.id === second && data.value.action === 'release') released = true;
        result = { ok:true };
      }
      if (data.operation === 'adminPolicy') {
        enabled = data.value.enabled;
        document.body.dataset.policy = String(enabled);
        result = { enabled };
      }
      if (data.operation === 'adminCreation') result = { restricted, revision, userIds,
        members:[{ id:first, name:'Owner', owner:true }, { id:second, name:'Member', owner:false }] };
      if (data.operation === 'adminCreationSet') {
        if (document.body.dataset.conflict === 'true') {
          frame.contentWindow?.postMessage({ type:'worker-studio-response', id:data.id, error:'worker_conflict' }, location.origin);
          return;
        }
        restricted = data.value.restricted; userIds = data.value.userIds; revision++;
        document.body.dataset.creation = JSON.stringify({ restricted, userIds });
        result = { restricted, userIds, revision };
      }
      frame.contentWindow?.postMessage({ type:'worker-studio-response', id:data.id, result }, location.origin);
    });
    frame.src = '/worker-studio/index.html';
    document.body.append(frame);
  }, { language, mode, denied, labels:messages.workerPlatform, adminLabels, creationLabels:messages.workerCreation, first, second });
  return { frame:page.frameLocator('iframe'), labels:messages.workerAdmin, platform:messages.workerPlatform, creation:messages.workerCreation };
}

test('owner selects who may publish new workers', async ({ page }) => {
  const { frame, creation } = await openAdmin(page, 'en', 'light');
  await frame.getByRole('checkbox', { name:creation.restrict }).check();
  await frame.getByRole('checkbox', { name:'Member', exact:true }).check();
  await frame.getByRole('button', { name:creation.save }).click();
  await expect(frame.getByRole('alertdialog')).toBeVisible();
  await frame.getByRole('button', { name:creation.save }).last().click();
  await expect(page.locator('body')).toHaveAttribute('data-creation', JSON.stringify({ restricted:true, userIds:[second] }));
  await expect(frame.getByRole('checkbox', { name:'Owner', exact:true })).toHaveCount(0);
});

test('conflicting access changes can be reloaded without overwriting them', async ({ page }) => {
  const { frame, creation, platform } = await openAdmin(page, 'en', 'light');
  await frame.getByRole('checkbox', { name:creation.restrict }).check();
  await frame.getByRole('textbox', { name:creation.search }).fill('missing');
  await expect(frame.getByText(creation.noMembers)).toBeVisible();
  await frame.getByRole('textbox', { name:creation.search }).fill('Member');
  await frame.getByRole('checkbox', { name:'Member', exact:true }).check();
  await page.locator('body').evaluate(element => { element.dataset.conflict = 'true'; });
  await frame.getByRole('button', { name:creation.save }).click();
  await frame.getByRole('button', { name:creation.save }).last().click();
  await expect(frame.getByText(creation.conflict)).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await frame.getByRole('button', { name:platform.retry }).click();
  await expect(frame.getByRole('checkbox', { name:creation.restrict })).not.toBeChecked();
  expect(await page.locator('body').getAttribute('data-creation')).toBeNull();
});

test('owner pages through jobs and confirms pause and release', async ({ page }) => {
  const { frame, labels, platform } = await openAdmin(page, 'en', 'light');
  await expect(frame.getByRole('heading', { name:labels.title })).toBeVisible();
  await expect(frame.getByText('Rate limited: 1')).toBeVisible();
  await expect(frame.getByText('Tasks', { exact:true }).filter({ visible:true })).toBeVisible();
  await frame.getByRole('button', { name:labels.next }).click();
  await expect(frame.getByText(labels.privateWorker).filter({ visible:true })).toBeVisible();
  await frame.getByRole('button', { name:labels.release }).click();
  await expect(frame.getByRole('alertdialog')).toBeVisible();
  await frame.getByRole('button', { name:labels.confirm }).click();
  await expect(page.locator('body')).toHaveAttribute('data-last-action', 'release');
  await frame.getByRole('button', { name:labels.previous }).click();
  await frame.getByRole('button', { name:platform.pause }).click();
  await frame.getByRole('button', { name:labels.confirm }).click();
  await expect(page.locator('body')).toHaveAttribute('data-last-action', 'pause');
  await expect(frame.getByText(labels.blocked).filter({ visible:true })).toBeVisible();
});

test('owner confirms disabling and re-enabling workspace workers', async ({ page }) => {
  const { frame, labels } = await openAdmin(page, 'en', 'light');
  await frame.getByRole('button', { name:labels.disableWorkers }).click();
  await expect(frame.getByText(labels.disableNotice)).toBeVisible();
  await frame.getByRole('button', { name:labels.confirm }).click();
  await expect(page.locator('body')).toHaveAttribute('data-policy', 'false');
  await expect(frame.getByText(labels.policyDisabled)).toBeVisible();
  await frame.getByRole('button', { name:labels.enableWorkers }).click();
  await expect(frame.getByText(labels.enableNotice)).toBeVisible();
  await frame.getByRole('button', { name:labels.confirm }).click();
  await expect(page.locator('body')).toHaveAttribute('data-policy', 'true');
  await expect(frame.getByText(labels.policyEnabled)).toBeVisible();
});

test('Persian dark mode uses RTL and denied users see no controls', async ({ page }) => {
  await page.setViewportSize({ width:390, height:800 });
  const { frame, labels } = await openAdmin(page, 'fa', 'dark', true);
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(frame.getByText(labels.accessDenied)).toBeVisible();
  await expect(frame.getByRole('button', { name:labels.confirm })).toHaveCount(0);
});

test('Persian owner view renders on a narrow screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width:390, height:800 });
  const { frame, labels, platform } = await openAdmin(page, 'fa', 'dark');
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(frame.getByRole('heading', { name:labels.title })).toBeVisible();
  const pause = frame.getByRole('button', { name:platform.pause });
  await expect(pause).toBeVisible();
  expect((await pause.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path:testInfo.outputPath('persian-dark.png') });
});
