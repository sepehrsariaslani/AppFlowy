import * as Y from 'yjs';
import { BlockType, YjsEditorKey as K } from '@/application/types';
import { alignSnapshotDiff, diffDocumentSnapshots, readDocumentSnapshot } from '../documentSnapshotText';
import { makeSnapshot } from './documentSnapshotFixture';

describe('document snapshot text', () => {
  it('aligns changed hunks without losing lines or original numbering', () => {
    const a = makeSnapshot('old\\nremoved\\nsame\\nlast');
    const b = makeSnapshot('new\\nsame\\nlast\\nadded');
    const diff = diffDocumentSnapshots(readDocumentSnapshot(a), readDocumentSnapshot(b))!;
    const rows = alignSnapshotDiff(diff);
    expect(rows.map((row) => [row.before?.number, row.after?.number, row.changed])).toEqual([
      [1, 1, true], [2, undefined, true], [3, 2, false], [4, 3, false], [undefined, 4, true],
    ]);
    expect(rows.flatMap((row) => row.before ? [row.before.line.text] : [])).toEqual(['old', 'removed', 'same', 'last']);
    expect(rows.flatMap((row) => row.after ? [row.after.line.text] : [])).toEqual(['new', 'same', 'last', 'added']);
    a.destroy();
    b.destroy();
  });

  it('reads historical order, omits external blocks, and never modifies Yjs state', () => {
    const doc = makeSnapshot('سلام\nworld', BlockType.GridBlock);
    const before = Y.encodeStateAsUpdate(doc);
    expect(readDocumentSnapshot(doc)).toEqual({ limited: false, lines: [
      { text: 'سلام', type: BlockType.Paragraph, omitted: false },
      { text: 'world', type: BlockType.Paragraph, omitted: false },
      { text: '', type: BlockType.GridBlock, omitted: true },
    ] });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    doc.destroy();
  });

  it('refuses malformed cycles and oversized comparisons', () => {
    const doc = makeSnapshot('hello');
    const root = doc.getMap(K.data_section).get(K.document) as Y.Map<unknown>;
    const meta = root.get(K.meta) as Y.Map<unknown>;
    const children = meta.get(K.children_map) as Y.Map<unknown>;
    (children.get('text') as Y.Array<string>).push(['page']);
    expect(() => readDocumentSnapshot(doc)).toThrow();
    doc.destroy();
    const large = makeSnapshot('x'.repeat(20001));
    const limited = readDocumentSnapshot(large);
    expect(limited.limited).toBe(true);
    expect(diffDocumentSnapshots(limited, limited)).toBeNull();
    large.destroy();
  });

  it('compares removed and added lines in chronological order', () => {
    const a = makeSnapshot('old\nsame');
    const b = makeSnapshot('new\nsame');
    expect(diffDocumentSnapshots(readDocumentSnapshot(a), readDocumentSnapshot(b))?.map(({ kind, text }) => [kind, text])).toEqual([
      ['removed', 'old'], ['added', 'new'], ['same', 'same'],
    ]);
    a.destroy();
    b.destroy();
  });
});
