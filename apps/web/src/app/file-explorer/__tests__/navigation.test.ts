import type { ExplorerItem } from '../contracts';
import {
  destinationFolders, folderColumns, formatSize, itemPath, matchesSearch, previewKind, sortItems, validPath,
} from '../src/navigation';

const make = (id: string, parent_id: string | null, mime_type: string | null, name: string): ExplorerItem => ({
  id, parent_id, mime_type, name, size: 0, favorite: false, tags: [], created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z', trashed_at: null, trash_root_id: null,
});
const root = make('root', null, null, 'پوشه');
const child = make('child', 'root', null, 'فرزند');
const file = { ...make('file', 'child', 'text/plain', 'گزارش'), tags: ['کتاب'] };
const items = [root, child, file];

it('formats sizes with localized numbers and binary units', () => {
  const units = ['بایت', 'کیبی‌بایت', 'مبی‌بایت', 'گیبی‌بایت'];
  expect(formatSize(0, 'fa', units)).toBe('۰ بایت');
  expect(formatSize(1024, 'fa', units)).toBe('۱ کیبی‌بایت');
  expect(formatSize(1536, 'en', ['B', 'KiB', 'MiB', 'GiB'])).toBe('1.5 KiB');
});

it('builds columns through folders and stops at files or invalid paths', () => {
  expect(itemPath(items, 'file')).toEqual(['root', 'child', 'file']);
  expect(folderColumns(items, ['root', 'child', 'file'])).toEqual([null, 'root', 'child']);
  expect(folderColumns(items, ['child'])).toEqual([null]);
});

it('excludes a folder and its descendants from move destinations', () => {
  expect(destinationFolders(items, 'root')).toEqual([]);
  expect(destinationFolders(items, 'child')).toEqual([root]);
  expect(destinationFolders([{ ...root, trashed_at: '2026-01-02' }, child, file], 'child')).toEqual([]);
});

it('finds Persian names and tags with Arabic letter variants', () => {
  expect(matchesSearch(file, 'كتاب')).toBe(true);
  expect(matchesSearch(file, 'گزارش')).toBe(true);
  expect(matchesSearch(file, 'ناموجود')).toBe(false);
});

it('sorts folders first and only previews safe media types', () => {
  expect(sortItems([file, child, root], 'name', 'fa', false)[2]).toBe(file);
  expect(previewKind('image/png')).toBe('image');
  expect(previewKind('image/svg+xml')).toBeNull();
  expect(previewKind('text/html')).toBe('text');
  expect(previewKind('application/octet-stream')).toBeNull();
});

it('drops stale navigation after an item is moved or trashed', () => {
  expect(validPath([root, child, { ...file, trashed_at: '2026-01-02' }], ['root', 'child', 'file']))
    .toEqual(['root', 'child']);
  expect(validPath([root, child, { ...file, parent_id: null }], ['root', 'child', 'file']))
    .toEqual(['root', 'child']);
});
