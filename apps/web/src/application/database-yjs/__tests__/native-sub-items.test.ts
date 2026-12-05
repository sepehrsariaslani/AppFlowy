import { projectNativeSubItems, readNativeSubItems } from '@/application/database-yjs/native-sub-items';

function tree(parents: Record<string, string>, enabled = true) {
  const result = readNativeSubItems({ databaseSubItemsV1: { version: 1, enabled, parents } });

  if (!result) throw new Error('Invalid test fixture');
  return result;
}

describe('native sub-items projection for the web Grid', () => {
  it('preserves sibling order, nests visible rows and collapses descendants', () => {
    const structure = tree({ child: 'parent', grandchild: 'child', sibling: 'parent' });
    const order = ['child', 'parent', 'sibling', 'grandchild', 'other'];

    expect(projectNativeSubItems(order, structure, new Set())).toEqual([
      { id: 'parent', depth: 0, childCount: 2 },
      { id: 'child', depth: 1, childCount: 1 },
      { id: 'grandchild', depth: 2, childCount: 0 },
      { id: 'sibling', depth: 1, childCount: 0 },
      { id: 'other', depth: 0, childCount: 0 },
    ]);
    expect(projectNativeSubItems(order, structure, new Set(['parent'])).map(({ id }) => id)).toEqual([
      'parent',
      'other',
    ]);
  });

  it('never injects filtered rows and promotes their surviving descendants', () => {
    expect(projectNativeSubItems(['child', 'other'], tree({ child: 'hidden' }), new Set(['hidden']))).toEqual([
      { id: 'child', depth: 0, childCount: 0 },
      { id: 'other', depth: 0, childCount: 0 },
    ]);
  });

  it('rejects cycles and unknown formats without rewriting native metadata', () => {
    expect(readNativeSubItems({ databaseSubItemsV1: { version: 2, parents: {} } })).toBeNull();
    expect(readNativeSubItems({ databaseSubItemsV1: { version: 1, parents: { a: 'b', b: 'a' } } })).toBeNull();
    expect(readNativeSubItems({ databaseSubItemsV1: { version: 1, parents: { a: 9 } } })).toBeNull();
    expect(readNativeSubItems({ unrelated: 1 })).toBeNull();
  });

  it('honors the native disabled flag and legacy omission of enabled', () => {
    expect(projectNativeSubItems(['child', 'parent'], tree({ child: 'parent' }, false), new Set())).toEqual([
      { id: 'child', depth: 0, childCount: 0 },
      { id: 'parent', depth: 0, childCount: 0 },
    ]);
    expect(readNativeSubItems({ databaseSubItemsV1: { version: 1, parents: { child: 'parent' } } })?.enabled).toBe(true);
  });
});
