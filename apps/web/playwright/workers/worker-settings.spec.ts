import { expect, test, type Page } from '@playwright/test';

const workerId = '11111111-1111-4111-8111-111111111111';

async function openSettings(page: Page, language: 'fa'|'en', mode: 'light'|'dark') {
  await page.addInitScript(() => {
    localStorage.setItem('token', JSON.stringify({
      access_token:'test-access', refresh_token:'test-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600, user:{ id:'test-user' },
    }));
  });
  // Keep the isolated fixture stable while the Vite server watches source files.
  await page.route('**/@vite/client*', route => route.fulfill({
    contentType:'text/javascript', body:`
      export const createHotContext = () => ({ accept() {}, dispose() {}, prune() {}, on() {}, off() {},
        send() {}, invalidate() {}, decline() {}, data: {} });
      export function updateStyle(id, css) {
        let style = document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]');
        if (!style) { style = document.createElement('style'); style.setAttribute('data-vite-dev-id', id); document.head.append(style); }
        style.textContent = css;
      }
      export function removeStyle(id) {
        document.querySelector('style[data-vite-dev-id="' + CSS.escape(id) + '"]')?.remove();
      }
      export const injectQuery = url => url;
    `,
  }));
  await page.route('**/worker-settings-test-host*', route => route.fulfill({
    contentType:'text/html',
    body:`<!doctype html><html><head><script type="module">
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      </script></head>
      <body id="body"><div id="root"></div><script type="module" src="/playwright/workers/worker-settings-harness.tsx"></script></body></html>`,
  }));
  await page.route('**/agent-api/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/').slice(4).join('/');
    let body: unknown = [];
    if (path === 'workers/definitions') body = [
      { id:workerId, name:'Alpha', kind:'tool', current_version:2, can_manage:true, shared:false, source_shared:false },
    ];
    if (path === 'workers/definitions/' + workerId) body = {
      version:2, canManage:true, manifest:{ name:'Alpha', kind:'tool', entry:'index.ts', databases:{}, secrets:[], origins:[], oauth:[] },
      files:{ 'index.ts':'export default async function run() { return 1; }' },
    };
    if (path === 'workers/workspace-admin/access') body = { allowed:true };
    if (path === 'workers/creation-access') body = { canCreate:true };
    if (path === 'status') body = { activeChatgptId:null, connections:[] };
    if (path === 'models') body = [{ id:'model', name:'Model' }];
    if (path === 'workers/workspace-admin') body = {
      enabled:true, definitions:[], runs:[], jobs:{ enabled:0, paused:0 },
    };
    if (path === 'workers/workspace-admin/jobs') body = { jobs:[], next:null };
    if (path === 'workers/workspace-admin/creation-access') body = { restricted:false, revision:0, userIds:[], members:[] };
    await route.fulfill({ json:body });
  });
  await page.goto('/worker-settings-test-host?lang=' + language + '&mode=' + mode);
}

test('worker editing and workspace controls stay inside settings', async ({ page }, testInfo) => {
  await openSettings(page, 'en', 'light');
  await page.getByRole('button', { name:'Manage Alpha' }).click({ timeout:60000 });
  const frame = page.frameLocator('iframe[title="Worker Studio"]:visible');
  await expect(frame.getByRole('tab', { name:'Editor' })).toBeVisible({ timeout:60000 });
  await expect(frame.getByRole('textbox', { name:'Worker package (JSON)' })).toHaveValue(/Alpha/);
  await page.screenshot({ path:testInfo.outputPath('worker-settings-desktop.png') });
  await frame.getByRole('textbox', { name:'Worker name' }).fill('Updated Alpha');
  await expect(frame.getByRole('textbox', { name:'Worker package (JSON)' })).toHaveValue(/Updated Alpha/);
  await frame.getByRole('tab', { name:'Execution and jobs' }).click();
  await expect(frame.getByRole('button', { name:'Run', exact:true })).toBeVisible();
  await frame.getByRole('tab', { name:'Connections' }).click();
  await expect(frame.getByRole('heading', { name:'Connections' })).toBeVisible();
  await page.getByRole('tab', { name:'Workspace controls' }).click();
  await expect(page.frameLocator('iframe[title="Worker Studio"]:visible').getByRole('heading', { name:'Workspace worker administration' }))
    .toBeVisible();
  await page.getByRole('tab', { name:'Worker editor' }).click();
  await expect(frame.getByRole('tab', { name:'Connections' })).toHaveAttribute('aria-selected', 'true');
  await frame.getByRole('tab', { name:'Editor' }).click();
  await expect(frame.getByRole('textbox', { name:'Worker name' })).toHaveValue('Updated Alpha');
  expect(page.context().pages()).toHaveLength(1);
});

test('Persian settings and studio fit a narrow dark screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width:390, height:800 });
  await openSettings(page, 'fa', 'dark');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name:'ساخت ورکر' }).click({ timeout:60000 });
  const frame = page.frameLocator('iframe[title="استودیوی ورکر"]');
  await expect(frame.getByRole('tab', { name:'ویرایش', exact:true })).toBeVisible({ timeout:60000 });
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
  const size = await page.locator('iframe[title="استودیوی ورکر"]').boundingBox();
  expect(size?.width).toBeGreaterThan(350);
  expect(size?.height).toBeGreaterThan(400);
  await frame.getByRole('tab', { name:'اجرا و کارها' }).click();
  await expect(frame.getByRole('button', { name:'کارها', exact:true })).toBeVisible();
  await page.screenshot({ path:testInfo.outputPath('worker-settings-persian-dark.png') });
});
