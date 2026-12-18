import * as Y from 'yjs';

import { type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

import { readTemplateSources, templateSourceRowIds, writeTemplateSource } from '../source';

function database(doc: Y.Doc): YDatabase {
  const root = doc.getMap(E.data_section);
  let value = root.get(E.database) as YDatabase | undefined;

  if (!value) {
    value = new Y.Map() as YDatabase;
    root.set(E.database, value);
    value.set(K.id, 'database');
  }
  return value;
}

it('retains the template identity through Yjs sync and keeps concurrent row sources separate', () => {
  const first = new Y.Doc();
  const second = new Y.Doc();
  const original = database(first);

  Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
  const replica = database(second);

  writeTemplateSource(original, 'row-b', { templateId: 'template', name: 'سفارش' });
  writeTemplateSource(replica, 'row-a', { templateId: 'template', name: 'سفارش' });
  writeTemplateSource(replica, 'row-c', { templateId: 'other', name: 'سفارش' });
  const update = Y.encodeStateAsUpdate(second);

  Y.applyUpdate(first, update);
  Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
  expect(templateSourceRowIds(original, 'template')).toEqual(['row-a', 'row-b']);
  expect(templateSourceRowIds(replica, 'other')).toEqual(['row-c']);
  expect(readTemplateSources(replica).get('row-a')?.name).toBe('سفارش');
  first.destroy();
  second.destroy();
});

it('ignores malformed and unrelated metadata', () => {
  const doc = new Y.Doc();
  const value = database(doc);

  (value as Y.Map<unknown>).set('hambaftTemplateSourceV1:broken', '{');
  (value as Y.Map<unknown>).set('other', JSON.stringify({ templateId: 'x', name: 'X' }));
  expect(readTemplateSources(value).size).toBe(0);
  expect(() => writeTemplateSource(value, 'row', { templateId: '', name: 'X' })).toThrow();
  doc.destroy();
});
