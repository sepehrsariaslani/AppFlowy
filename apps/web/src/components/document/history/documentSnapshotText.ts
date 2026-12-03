import * as Y from 'yjs';

import { BlockType, YjsEditorKey as K } from '@/application/types';

export type SnapshotLine = { text: string; type: string; omitted: boolean };
export type SnapshotText = { lines: SnapshotLine[]; limited: boolean };
export type SnapshotDiffLine = SnapshotLine & { kind: 'same' | 'added' | 'removed' };

const MAX_BLOCKS = 256;
const MAX_CHARS = 20000;
const MAX_DIFF_LINES = 256;
const textual = new Set<string>([
  BlockType.Page, BlockType.Paragraph, BlockType.HeadingBlock, BlockType.QuoteBlock,
  BlockType.TodoListBlock, BlockType.BulletedListBlock, BlockType.NumberedListBlock,
  BlockType.ToggleListBlock, BlockType.CalloutBlock, BlockType.CodeBlock,
  BlockType.DividerBlock, BlockType.ColumnsBlock, BlockType.ColumnBlock,
  BlockType.TableBlock, BlockType.TableCell, BlockType.SimpleTableBlock,
  BlockType.SimpleTableRowBlock, BlockType.SimpleTableCellBlock,
]);

function map(value: unknown): Y.Map<unknown> {
  if (!(value instanceof Y.Map)) throw new Error('Invalid snapshot map');
  return value;
}

/** Reads only the selected snapshot's own tree. No editor, sync, network or live metadata. */
export function readDocumentSnapshot(doc: Y.Doc): SnapshotText {
  const root = map(doc.getMap(K.data_section).get(K.document));
  const blocks = map(root.get(K.blocks));
  const meta = map(root.get(K.meta));
  const children = map(meta.get(K.children_map));
  const texts = map(meta.get(K.text_map));
  const lines: SnapshotLine[] = [];
  const visited = new Set<string>();
  let chars = 0;
  let limited = false;

  function visit(id: unknown, parent?: string, depth = 0) {
    if (limited) return;
    if (typeof id !== 'string' || visited.has(id)) throw new Error('Invalid snapshot tree');
    if (visited.size >= MAX_BLOCKS || depth >= 64) { limited = true; return; }
    visited.add(id);
    const block = map(blocks.get(id));
    const type = block.get(K.block_type);
    if (typeof type !== 'string' || (parent !== undefined && block.get(K.block_parent) !== parent)) {
      throw new Error('Invalid snapshot block');
    }

    const externalId = block.get(K.block_external_id);
    const value = typeof externalId === 'string' ? texts.get(externalId) : undefined;
    if (value !== undefined && !(value instanceof Y.Text)) throw new Error('Invalid snapshot text');
    const omitted = !textual.has(type);
    // No resolution of embeds or inline references against live services.
    if (!omitted && value instanceof Y.Text && value.length > MAX_CHARS - chars) {
      limited = true;
      return;
    }
    const text = !omitted && value instanceof Y.Text ? value.toString() : '';
    chars += text.length;
    if (parent !== undefined || text) {
      for (const line of text.split('\n')) {
        if (lines.length >= MAX_DIFF_LINES) { limited = true; return; }
        lines.push({ text: line, type, omitted });
      }
    }
    // External blocks have no historical child object in a document snapshot.
    if (omitted) return;
    const childKey = block.get(K.block_children);
    if (typeof childKey !== 'string') throw new Error('Invalid snapshot children key');
    const array = children.get(childKey);
    if (array === undefined) return;
    if (!(array instanceof Y.Array)) throw new Error('Invalid snapshot children');
    for (let i = 0; i < array.length && !limited; i++) visit(array.get(i), id, depth + 1);
  }

  visit(root.get(K.page_id));
  return { lines, limited };
}

/** Bounded LCS; compare only complete previews, not truncated prefixes. */
export function diffDocumentSnapshots(older: SnapshotText, newer: SnapshotText): SnapshotDiffLine[] | null {
  const a = older.lines;
  const b = newer.lines;
  if (older.limited || newer.limited || a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES) return null;
  const same = (i: number, j: number) => a[i].text === b[j].text && a[i].type === b[j].type && a[i].omitted === b[j].omitted;
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = same(i, j) ? 1 + lcs[i + 1][j + 1] : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const result: SnapshotDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      result.push({ ...a[i++], kind: 'same' });
      j++;
    }
    else if (i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])) result.push({ ...a[i++], kind: 'removed' });
    else result.push({ ...b[j++], kind: 'added' });
  }
  return result;
}

export type SnapshotComparisonCell = { line: SnapshotDiffLine; number: number };
export type SnapshotComparisonRow = {
  before?: SnapshotComparisonCell;
  after?: SnapshotComparisonCell;
  changed: boolean;
};

/**
 * Align unchanged LCS lines. Within each changed hunk, line numbers retain
 * original order and empty cells are intentional. Pairing is for presentation
 * only, never a claim that two lines share a stable block ID.
 */
export function alignSnapshotDiff(diff: SnapshotDiffLine[]): SnapshotComparisonRow[] {
  const rows: SnapshotComparisonRow[] = [];
  let beforeNumber = 0;
  let afterNumber = 0;
  let removed: SnapshotComparisonCell[] = [];
  let added: SnapshotComparisonCell[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      rows.push({ before: removed[i], after: added[i], changed: true });
    }
    removed = [];
    added = [];
  };
  for (const line of diff) {
    if (line.kind === 'removed') removed.push({ line, number: ++beforeNumber });
    else if (line.kind === 'added') added.push({ line, number: ++afterNumber });
    else {
      flush();
      rows.push({
        before: { line, number: ++beforeNumber },
        after: { line, number: ++afterNumber },
        changed: false,
      });
    }
  }
  flush();
  return rows;
}
