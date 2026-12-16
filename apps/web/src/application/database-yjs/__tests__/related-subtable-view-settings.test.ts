import * as Y from 'yjs';

import type { YDatabaseView, YDoc } from '@/application/types';
import { YjsDatabaseKey as K, YjsEditorKey } from '@/application/types';

import {
  parseRelatedSubtableViewSettings,
  readRelatedSubtableViewSettings,
  writeRelatedSubtableViewSettings,
} from '../related-subtable-view-settings';

describe('related subtable view settings', () => {
  it('persists a view projection per Relation property and preserves other property settings', () => {
    const doc = new Y.Doc() as YDoc;
    const view = new Y.Map() as YDatabaseView;
    const fieldSettings = new Y.Map();
    const relationSettings = new Y.Map();

    relationSettings.set(K.visibility, 1);
    fieldSettings.set('tasks-relation', relationSettings);
    view.set(K.field_settings, fieldSettings);
    doc.getMap(YjsEditorKey.data_section).set('view', view);

    const settings = {
      columns: ['title', 'due-date'],
      sort: { id: 'due-date', direction: 'ascending' as const },
      showTotals: true as const,
      range: { id: 'estimate', minimum: 2, maximum: null, emptyOnly: false },
      checkbox: { id: 'done', state: 'unchecked' as const },
      date: {
        id: 'due-date',
        presence: 'between' as const,
        from: '1405/09/01',
        to: '1405/09/15',
        start: 1796083200000,
        end: 1797388800000,
        persian: true,
      },
      select: { id: 'status', optionId: 'in-progress' },
    };

    writeRelatedSubtableViewSettings(view, 'tasks-relation', settings);
    const restored = new Y.Doc({ guid: doc.guid }) as YDoc;

    Y.applyUpdate(restored, Y.encodeStateAsUpdate(doc));
    const restoredView = restored.getMap(YjsEditorKey.data_section).get('view') as YDatabaseView;

    expect(readRelatedSubtableViewSettings(restoredView, 'tasks-relation')).toEqual(settings);
    expect((restoredView.get(K.field_settings)?.get('tasks-relation') as Y.Map<unknown>).get(K.visibility)).toBe(1);
    expect(readRelatedSubtableViewSettings(restoredView, 'another-relation')).toEqual({});
  });

  it('ignores malformed and unsafe persisted settings', () => {
    expect(parseRelatedSubtableViewSettings('{')).toEqual({});
    expect(parseRelatedSubtableViewSettings(JSON.stringify({ version: 1, columns: ['a', 'a'] }))).toEqual({});
    expect(parseRelatedSubtableViewSettings(JSON.stringify({ version: 1, columns: ['a', 'b'] })))
      .toEqual({ columns: ['a', 'b'] });
    expect(
      parseRelatedSubtableViewSettings(JSON.stringify({ version: 2, sort: { id: 'name', direction: 'ascending' } }))
    ).toEqual({});
    expect(
      parseRelatedSubtableViewSettings(
        JSON.stringify({ version: 1, range: { id: 'price', minimum: 10, maximum: 1, emptyOnly: false } })
      )
    ).toEqual({});
    expect(
      parseRelatedSubtableViewSettings(
        JSON.stringify({ version: 1, select: { id: 'status', optionId: 'x'.repeat(257) } })
      )
    ).toEqual({});
  });
});
