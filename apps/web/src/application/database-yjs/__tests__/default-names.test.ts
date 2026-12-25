import { t } from 'i18next';
import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { defaultFieldLabel, defaultViewLabel, localizeCreatedDatabaseFields } from '@/application/database-yjs/default-names';
import { CollabOrigin, YjsDatabaseKey } from '@/application/types';

jest.mock('i18next', () => ({ t: jest.fn() }));

beforeEach(() => {
  (t as jest.Mock).mockImplementation((key: string, options: { defaultValue: string }) => (({
    'databaseDefaults.views.grid': 'جدول',
    'databaseDefaults.fields.date': 'تاریخ',
    'databaseDefaults.initial.name': 'نام',
    'databaseDefaults.initial.done': 'انجام شد',
  } as Record<string, string>)[key] ?? options.defaultValue));
});

it('localizes generated view and property names and falls back for unknown names', () => {
  expect(defaultViewLabel('Grid')).toBe('جدول');
  expect(defaultViewLabel('My view')).toBe('My view');
  expect(defaultFieldLabel(FieldType.DateTime, 'Date')).toBe('تاریخ');
});

it('writes only known initial names through the local collaboration origin', () => {
  const doc = new Y.Doc();
  const database = new Y.Map();
  const fields = new Y.Map();
  const field = (name: string) => { const result = new Y.Map(); result.set('name', name); return result; };
  fields.set('a', field('Name'));
  fields.set('b', field('Done'));
  fields.set('c', field('نام اختصاصی'));
  database.set('fields', fields);
  doc.getMap('data').set('database', database);
  const origins: unknown[] = [];
  doc.on('update', (_update, origin) => origins.push(origin));
  localizeCreatedDatabaseFields(doc);
  expect((fields.get('a') as Y.Map<unknown>).get(YjsDatabaseKey.name)).toBe('نام');
  expect((fields.get('b') as Y.Map<unknown>).get(YjsDatabaseKey.name)).toBe('انجام شد');
  expect((fields.get('c') as Y.Map<unknown>).get(YjsDatabaseKey.name)).toBe('نام اختصاصی');
  expect(origins).toEqual([CollabOrigin.Local]);
  doc.destroy();
});
