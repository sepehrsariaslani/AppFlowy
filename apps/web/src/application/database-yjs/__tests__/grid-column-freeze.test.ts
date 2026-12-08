import * as Y from 'yjs';

import {
  createFrozenColumnRangeExtractor,
  getFrozenColumnIndex,
  readFrozenGridColumnId,
  writeFrozenGridColumnId,
} from '../grid-column-freeze';

function createView() {
  const doc = new Y.Doc();
  const view = new Y.Map();

  doc.getMap('test').set('view', view);

  return { doc, view: view as never as import('@/application/types').YDatabaseView };
}

describe('grid column freeze settings', () => {
  it('reads a frozen field id and resolves it against visible column order', () => {
    const { doc, view } = createView();

    expect(readFrozenGridColumnId(view)).toBeUndefined();
    writeFrozenGridColumnId(view, 'status');

    expect(readFrozenGridColumnId(view)).toBe('status');
    expect(getFrozenColumnIndex([{ fieldId: 'name' }, { fieldId: 'status' }], 'status')).toBe(1);
    expect(getFrozenColumnIndex([{ fieldId: 'name' }], 'hidden-status')).toBe(-1);
    expect(getFrozenColumnIndex([{ fieldId: 'name' }, {}], 'status')).toBe(-1);
    doc.destroy();
  });

  it('preserves existing grid layout values and removes only the frozen field setting', () => {
    const { doc, view } = createView();
    const layouts = new Y.Map();
    const gridSettings = new Y.Map();

    view.set('layout_settings', layouts);
    layouts.set('0', gridSettings);
    gridSettings.set('hide_empty_groups', false);
    gridSettings.set('custom_existing_option', 'keep');

    expect(writeFrozenGridColumnId(view, 'name')).toBe(true);
    expect(gridSettings.get('frozen_column_id')).toBe('name');
    expect(gridSettings.get('hide_empty_groups')).toBe(false);
    expect(gridSettings.get('custom_existing_option')).toBe('keep');

    expect(writeFrozenGridColumnId(view, undefined)).toBe(true);
    expect(gridSettings.has('frozen_column_id')).toBe(false);
    expect(gridSettings.get('hide_empty_groups')).toBe(false);
    expect(gridSettings.get('custom_existing_option')).toBe('keep');
    doc.destroy();
  });

  it('does not create empty layout metadata when clearing an unset freeze', () => {
    const { doc, view } = createView();

    expect(writeFrozenGridColumnId(view, undefined)).toBe(false);
    expect(view.has('layout_settings')).toBe(false);
    doc.destroy();
  });
});

describe('frozen horizontal virtual range', () => {
  const range = { startIndex: 4, endIndex: 6, overscan: 0, count: 10 };

  it('keeps the existing range unchanged when no column is frozen', () => {
    expect(createFrozenColumnRangeExtractor(-1)(range)).toEqual([4, 5, 6]);
  });

  it('adds every column through the frozen boundary to the virtual range', () => {
    expect(createFrozenColumnRangeExtractor(2)(range)).toEqual([0, 1, 2, 4, 5, 6]);
  });

  it('clamps a stale boundary to the last available column', () => {
    expect(createFrozenColumnRangeExtractor(20)(range)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
