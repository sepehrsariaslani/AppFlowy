import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

async function openExplorer(page: Page, language: 'fa' | 'en', failUploadOnce?: string) {
  const translations = JSON.parse(readFileSync(path.resolve('src/@types/translations/' + language + '.json'), 'utf8'));
  await page.route('**/__explorer_fixture__', (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html><body></body></html>',
  }));
  await page.goto('/__explorer_fixture__');
  await page.evaluate(async ({ labels, language, failUploadOnce }) => {
    const contractUrl = '/astryx-file-explorer/contracts.ts';
    const { isExplorerRequest } = await import(/* @vite-ignore */ contractUrl);
    type Item = {
      id: string; parent_id: string | null; name: string; mime_type: string | null; size: number;
      favorite: boolean; tags: string[]; created_at: string; updated_at: string;
      trashed_at: string | null; trash_root_id: string | null;
    };
    const items: Item[] = [];
    const content = new Map<string, Blob>();
    const uploads: { name: string; text: string; parent: string | null }[] = [];
    let failedUpload = false;
    document.documentElement.style.setProperty('--bg-body', '#191919');
    document.documentElement.style.setProperty('--text-primary', '#e9e9e7');
    document.documentElement.style.setProperty('--text-secondary', '#b9b7b3');
    document.documentElement.style.setProperty('--border-primary', '#303030');
    document.documentElement.style.setProperty('--fill-theme-thick', '#1b6dc2');
    const add = (name: string, parent_id: string | null, file?: File) => {
      const now = new Date().toISOString();
      const item: Item = {
        id: crypto.randomUUID(), parent_id, name, mime_type: file ? file.type || 'application/octet-stream' : null,
        size: file?.size ?? 0, favorite: false, tags: [], created_at: now, updated_at: now,
        trashed_at: null, trash_root_id: null,
      };
      items.push(item);
      if (file) content.set(item.id, file);
      return item;
    };
    const frame = document.createElement('iframe');
    frame.src = '/astryx-file-explorer/index.html';
    frame.title = 'Explorer fixture';
    frame.style.cssText = 'width:100%;height:740px;border:0';
    const send = (message: unknown) => frame.contentWindow?.postMessage(message, location.origin);
    window.addEventListener('message', async (event) => {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      const message = event.data;
      if (message.type === 'file-explorer-ready') {
        send({ type: 'file-explorer-init', language, mode: 'dark', labels, tokens: {}, initialId: null,
          linkBase: location.origin + '/files/', canWrite: true });
        return;
      }
      if (!isExplorerRequest(message)) return;
      const op = message.operation;
      let data: unknown;
      const item = 'id' in op ? items.find((entry) => entry.id === op.id) : undefined;
      if (op.op === 'list') data = structuredClone(items);
      if (op.op === 'folder') data = add(op.name, op.parent_id);
      if (op.op === 'upload') {
        uploads.push({ name: op.file.name, text: await op.file.text(), parent: op.parent_id });
        document.documentElement.dataset.uploads = JSON.stringify(uploads);
        if (op.file.name === failUploadOnce && !failedUpload) {
          failedUpload = true;
          send({ type: 'file-explorer-response', requestId: message.requestId, error: 'failed' });
          return;
        }
        data = add(op.file.name, op.parent_id, op.file);
      }
      if (op.op === 'content') data = content.get(op.id);
      if (op.op === 'sources') {
        const databaseId = '20000000-0000-4000-8000-000000000002';
        const viewId = '30000000-0000-4000-8000-000000000003';
        const rowId = '40000000-0000-4000-8000-000000000004';
        const pageId = '50000000-0000-4000-8000-000000000005';
        const row = { kind: 'row', databaseId, viewId, rowId };
        const source = { kind: 'page', pageId };
        const href = '/app/workspace/' + viewId + '?r=' + rowId;
        if (op.location.kind === 'databases') data = { entries: [{ id: databaseId, name: 'Products',
          location: { kind: 'rows', databaseId, viewId } }], next: null };
        if (op.location.kind === 'rows') data = { entries: [{ id: rowId, name: 'Chair', description: 'Wooden chair',
          location: row, href, cover: { id: 'f:media:photo', source: row, mime: 'image/png' } }], next: null };
        if (op.location.kind === 'row') data = { entries: [{ id: 'f:media:photo', name: 'chair.png',
          file: { source: row, mime: 'image/png' }, href }], next: null };
        if (op.location.kind === 'pages') data = op.offset === 0 ? { entries: [], next: 16 } :
          { entries: [{ id: pageId, name: 'Notes', location: source, href: '/app/workspace/' + pageId }], next: null };
        if (op.location.kind === 'page') data = { entries: [], next: null };
      }
      if (op.op === 'source-content') {
        data = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='), (c) => c.charCodeAt(0))],
          { type: 'image/png' });
      }
      if (op.op === 'update' && item) Object.assign(item, op.changes, op.changes.move_to_root ? { parent_id: null } : {});
      if (op.op === 'trash' && item) Object.assign(item, { trashed_at: new Date().toISOString(), trash_root_id: item.id });
      if (op.op === 'restore' && item) Object.assign(item, { trashed_at: null, trash_root_id: null });
      if (op.op === 'purge' && item) items.splice(items.indexOf(item), 1);
      send({ type: 'file-explorer-response', requestId: message.requestId, data });
    });
    document.body.append(frame);
  }, { labels: translations.fileExplorer, language, failUploadOnce });
  return page.frameLocator('iframe[title="Explorer fixture"]');
}

test('creates a folder, uploads, previews, renames and restores a file', async ({ page }) => {
  const frame = await openExplorer(page, 'en');
  await frame.getByRole('button', { name: 'New folder' }).click();
  await frame.getByRole('textbox', { name: 'Folder name' }).fill('Projects');
  await frame.getByRole('button', { name: 'Save', exact: true }).click();
  await frame.getByText('Projects', { exact: true }).first().click();
  await frame.locator('input[type=file]').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Hello explorer'),
  });
  await frame.getByText('notes.txt', { exact: true }).first().click();
  await expect(frame.getByText('Hello explorer')).toBeVisible();
  await frame.getByRole('button', { name: 'Rename' }).click();
  await frame.getByRole('textbox', { name: 'Name' }).fill('renamed.txt');
  await frame.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(frame.getByText('renamed.txt', { exact: true }).first()).toBeVisible();
  await frame.getByRole('button', { name: 'Move to trash' }).click();
  await frame.getByRole('button', { name: 'Move to trash', exact: true }).last().click();
  await frame.getByRole('radio', { name: 'Trash', exact: true }).click();
  await frame.getByText('renamed.txt', { exact: true }).first().click();
  await frame.getByRole('button', { name: 'Restore' }).click();
  await expect(frame.getByText('Trash is empty.')).toBeVisible();
});

test('renders Persian RTL and switches view modes', async ({ page }) => {
  const frame = await openExplorer(page, 'fa');
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(frame.getByRole('heading', { name: 'مدیریت فایل‌ها' })).toBeVisible();
  const heading = frame.getByRole('heading', { name: 'مدیریت فایل‌ها' });
  await expect(heading).toHaveCSS('color', 'rgb(233, 233, 231)');
  await expect(heading).toHaveCSS('font-family', /Peyda/);
  for (const label of ['بارگذاری فایل', 'پوشهٔ جدید', 'فایل‌های من', 'علاقه‌مندی‌ها', 'سطل زباله']) {
    await expect(frame.getByText(label, { exact: true }).first()).toHaveCSS('font-family', /Peyda/);
  }
  const font = await heading.evaluate(async (element) => {
    await element.ownerDocument.fonts.load('600 16px Peyda');
    return [...element.ownerDocument.fonts].some((face) => face.family === 'Peyda' && face.weight === '600' && face.status === 'loaded');
  });
  expect(font).toBe(true);
  await frame.getByLabel('نمای شبکه‌ای').click();
  await expect(frame.getByLabel('نمای شبکه‌ای')).toBeVisible();
});

test('uploads multiple files and retries only the unfinished files in their folder', async ({ page }) => {
  const frame = await openExplorer(page, 'en', 'second.txt');
  await frame.getByRole('button', { name: 'New folder' }).click();
  await frame.getByRole('textbox', { name: 'Folder name' }).fill('Projects');
  await frame.getByRole('button', { name: 'Save', exact: true }).click();
  await frame.getByText('Projects', { exact: true }).first().click();
  const chooser = page.waitForEvent('filechooser');
  await frame.getByRole('button', { name: 'Upload files' }).click();
  await (await chooser).setFiles([
    { name: 'گزارش.txt', mimeType: 'text/plain', buffer: Buffer.from('سلام') },
    { name: 'second.txt', mimeType: 'text/plain', buffer: Buffer.from('second') },
    { name: 'third.txt', mimeType: 'text/plain', buffer: Buffer.from('third') },
  ]);
  await expect(frame.getByRole('alert')).toBeVisible();
  await frame.getByRole('button', { name: 'Try again' }).click();
  await expect(frame.getByText('Files uploaded.')).toBeVisible();
  const uploads = JSON.parse((await page.locator('html').getAttribute('data-uploads'))!);
  expect(uploads.map((file: { name: string }) => file.name)).toEqual(['گزارش.txt', 'second.txt', 'second.txt', 'third.txt']);
  expect(uploads[0].text).toBe('سلام');
  expect(uploads[0].parent).toBeTruthy();
  expect(uploads.every((file: { parent: string }) => file.parent === uploads[0].parent)).toBe(true);
  await expect(frame.getByText('third.txt', { exact: true }).first()).toBeVisible();
});

test('browses database products and page files, previews and copies a source file', async ({ page }) => {
  const frame = await openExplorer(page, 'en');
  await frame.getByRole('radio', { name: 'Databases', exact: true }).click();
  await frame.getByRole('radio', { name: 'Gallery' }).click();
  await frame.getByText('Products', { exact: true }).click();
  await expect(frame.getByText('Wooden chair')).toBeVisible();
  await expect(frame.locator('.thumbnail img')).toBeVisible();
  await frame.getByText('Chair', { exact: true }).click();
  await frame.getByText('chair.png', { exact: true }).click();
  await expect(frame.getByRole('img', { name: 'chair.png' })).toBeVisible();
  await expect(frame.getByRole('complementary').getByRole('link', { name: 'Open source' })).toHaveAttribute('href', /\?r=/);
  await frame.getByRole('button', { name: 'Save a copy to My files' }).click();
  await expect(frame.getByText('Copy saved to My files.')).toBeVisible();
  await frame.getByRole('radio', { name: 'Pages with files' }).click();
  await expect(frame.getByText('Notes', { exact: true })).toBeVisible();
  await frame.getByRole('radio', { name: 'My files', exact: true }).first().click();
  await expect(frame.getByText('chair.png', { exact: true }).first()).toBeVisible();
});

test('shows source navigation in Persian with Peyda and RTL', async ({ page }) => {
  const frame = await openExplorer(page, 'fa');
  await frame.getByRole('radio', { name: 'دیتابیس‌ها' }).click();
  await expect(frame.getByText('Products', { exact: true })).toBeVisible();
  await expect(frame.getByRole('radio', { name: 'صفحه‌های دارای فایل' })).toHaveCSS('font-family', /Peyda/);
  await expect(frame.locator('html')).toHaveAttribute('dir', 'rtl');
});


test('switches all four views for virtual database folders', async ({ page }) => {
  const frame = await openExplorer(page, 'en');
  await frame.getByRole('radio', { name: 'Databases', exact: true }).click();
  await frame.getByText('Products', { exact: true }).click();
  await expect(frame.locator('.columns .column')).toHaveCount(2);
  for (const [label, selector] of [['Grid', '.tiles:not(.gallery)'], ['List', '.source-list'], ['Gallery', '.tiles.gallery'], ['Columns', '.columns']] as const) {
    await frame.getByRole('radio', { name: label }).click();
    await expect(frame.locator(selector)).toBeVisible();
    await expect(frame.getByText('Chair', { exact: true })).toBeVisible();
  }
});
