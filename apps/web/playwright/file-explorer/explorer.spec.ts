import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

async function openExplorer(page: Page, language: 'fa' | 'en') {
  const translations = JSON.parse(readFileSync(path.resolve('src/@types/translations/' + language + '.json'), 'utf8'));
  await page.route('**/__explorer_fixture__', (route) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html><body></body></html>',
  }));
  await page.goto('/__explorer_fixture__');
  await page.evaluate(({ labels, language }) => {
    type Item = {
      id: string; parent_id: string | null; name: string; mime_type: string | null; size: number;
      favorite: boolean; tags: string[]; created_at: string; updated_at: string;
      trashed_at: string | null; trash_root_id: string | null;
    };
    const items: Item[] = [];
    const content = new Map<string, Blob>();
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
    window.addEventListener('message', (event) => {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      const message = event.data;
      if (message.type === 'file-explorer-ready') {
        send({ type: 'file-explorer-init', language, mode: 'light', labels, tokens: {}, initialId: null,
          linkBase: location.origin + '/files/', canWrite: true });
        return;
      }
      if (message.type !== 'file-explorer-request') return;
      const op = message.operation;
      let data: unknown;
      const item = items.find((entry) => entry.id === op.id);
      if (op.op === 'list') data = structuredClone(items);
      if (op.op === 'folder') data = add(op.name, op.parent_id);
      if (op.op === 'upload') data = add(op.file.name, op.parent_id, op.file);
      if (op.op === 'content') data = content.get(op.id);
      if (op.op === 'update' && item) Object.assign(item, op.changes, op.changes.move_to_root ? { parent_id: null } : {});
      if (op.op === 'trash' && item) Object.assign(item, { trashed_at: new Date().toISOString(), trash_root_id: item.id });
      if (op.op === 'restore' && item) Object.assign(item, { trashed_at: null, trash_root_id: null });
      if (op.op === 'purge' && item) items.splice(items.indexOf(item), 1);
      send({ type: 'file-explorer-response', requestId: message.requestId, data });
    });
    document.body.append(frame);
  }, { labels: translations.fileExplorer, language });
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
  await frame.getByLabel('نمای شبکه‌ای').click();
  await expect(frame.getByLabel('نمای شبکه‌ای')).toBeVisible();
});
