import { Element, Node, Path, Range, Text } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { assertDocExists, getBlock, getChildrenArray, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { editorCanWrite, runStructuralEdit, writableBlockPath } from './structural-selection';

const MAX_CELLS = 1000;

export function parseTableTSV(text: string): string[][] {
  // A single final line ending is a clipboard record terminator.
  return text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((row) => row.split('\t'));
}

export function parseClipboardHTMLTable(html: string): string[][] | null {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tables = doc.querySelectorAll('table');
    if (tables.length !== 1) return null;
    const rows = Array.from(tables[0].rows);
    if (!rows.length) return null;
    const matrix = rows.map((row) => Array.from(row.cells).map((cell) => {
      if (cell.colSpan !== 1 || cell.rowSpan !== 1) throw new Error('Unsupported merged cell');
      return cell.textContent ?? '';
    }));
    return matrix;
  } catch {
    return null;
  }
}

/** Replace a rectangular set of plain-text cells in one local history edit.
 * All targets must exist in both Slate and Yjs before any write. */
export function pasteTableCells(editor: YjsEditor, rows: string[][]): boolean {
  if (!editorCanWrite(editor) || editor.firstBody || !editor.selection ||
      !Range.isCollapsed(editor.selection) || !rows.length || !rows[0].length ||
      rows.length * rows[0].length > MAX_CELLS || rows.some((row) => row.length !== rows[0].length)) return false;

  return runStructuralEdit(editor, () => {
    const selection = editor.selection;
    if (!editorCanWrite(editor) || !selection || !Range.isCollapsed(selection)) return false;
    const root = editor.sharedRoot;
    const targets: { text: NonNullable<ReturnType<typeof getText>>; value: string }[] = [];
    let firstParagraphPath: Path;

    try {
      const entry = getBlockEntry(editor, selection.anchor);
      if (!entry || entry[1].length < 4 || entry[0].type !== BlockType.Paragraph) return false;
      const cellPath = Path.parent(entry[1]);
      const rowPath = Path.parent(cellPath);
      const tablePath = Path.parent(rowPath);
      const table = Node.get(editor, tablePath);
      const rowIndex = rowPath[rowPath.length - 1];
      const colIndex = cellPath[cellPath.length - 1];
      if (!Element.isElement(table) || table.type !== BlockType.SimpleTableBlock ||
          !table.blockId || !writableBlockPath(editor, [table, tablePath])) return false;

      const tableBlock = getBlock(table.blockId, root);
      const rowIds = tableBlock && getChildrenArray(tableBlock.get(YjsEditorKey.block_children), root)?.toArray();
      if (!tableBlock || tableBlock.get(YjsEditorKey.block_type) !== BlockType.SimpleTableBlock ||
          !rowIds || rowIds.length !== table.children.length || new Set(rowIds).size !== rowIds.length ||
          rowIndex + rows.length > rowIds.length) return false;

      const seen = new Set<string>();
      for (let r = 0; r < rows.length; r++) {
        const ri = rowIndex + r;
        const row = table.children[ri];
        if (!Element.isElement(row) || row.type !== BlockType.SimpleTableRowBlock || row.blockId !== rowIds[ri]) return false;
        const rowBlock = getBlock(rowIds[ri], root);
        if (!rowBlock || rowBlock.get(YjsEditorKey.block_type) !== BlockType.SimpleTableRowBlock ||
            rowBlock.get(YjsEditorKey.block_parent) !== table.blockId) return false;
        const cellIds = getChildrenArray(rowBlock.get(YjsEditorKey.block_children), root)?.toArray();
        if (!cellIds || cellIds.length !== row.children.length || new Set(cellIds).size !== cellIds.length ||
            colIndex + rows[r].length > cellIds.length) return false;

        for (let c = 0; c < rows[r].length; c++) {
          const ci = colIndex + c;
          const cell = row.children[ci];
          if (!Element.isElement(cell) || cell.type !== BlockType.SimpleTableCellBlock ||
              cell.blockId !== cellIds[ci] || cell.children.length !== 1) return false;
          const paragraph = cell.children[0];
          if (!Element.isElement(paragraph) || paragraph.type !== BlockType.Paragraph ||
              !paragraph.blockId || paragraph.children.length !== 1) return false;
          const wrapper = paragraph.children[0];
          const targetPath = [...tablePath, ri, ci, 0];
          if (!Element.isElement(wrapper) || wrapper.type !== YjsEditorKey.text ||
              !wrapper.children.every(Text.isText) || !writableBlockPath(editor, [paragraph, targetPath])) return false;

          const cellBlock = getBlock(cellIds[ci], root);
          const paragraphBlock = getBlock(paragraph.blockId, root);
          const paragraphIds = cellBlock && getChildrenArray(cellBlock.get(YjsEditorKey.block_children), root)?.toArray();
          const childIds = paragraphBlock && getChildrenArray(paragraphBlock.get(YjsEditorKey.block_children), root);
          if (!cellBlock || cellBlock.get(YjsEditorKey.block_type) !== BlockType.SimpleTableCellBlock ||
              cellBlock.get(YjsEditorKey.block_parent) !== row.blockId ||
              !paragraphIds || paragraphIds.length !== 1 || paragraphIds[0] !== paragraph.blockId ||
              !paragraphBlock || paragraphBlock.get(YjsEditorKey.block_type) !== BlockType.Paragraph ||
              paragraphBlock.get(YjsEditorKey.block_parent) !== cell.blockId || !childIds || childIds.length) return false;

          const textId = paragraphBlock.get(YjsEditorKey.block_external_id);
          const text = textId && getText(textId, root);
          // Do not strip existing marks, inline references, formulas or comments.
          if (!text || wrapper.textId !== textId || seen.has(textId) ||
              text.toDelta().some((op: { insert?: unknown; attributes?: object }) =>
                typeof op.insert !== 'string' || !!(op.attributes && Object.keys(op.attributes).length)) ||
              text.toString() !== Node.string(wrapper)) return false;
          seen.add(textId);
          targets.push({ text, value: rows[r][c] });
        }
      }
      firstParagraphPath = [...tablePath, rowIndex, colIndex, 0];
      if (!Path.equals(entry[1], firstParagraphPath)) return false;
    } catch {
      return false;
    }

    // No potentially failing validation or asynchronous work in this transaction.
    const doc = assertDocExists(root);
    editor.deselect();
    doc.transact(() => {
      for (const { text, value } of targets) {
        if (text.toString() === value) continue;
        if (text.length) text.delete(0, text.length);
        if (value) text.insert(0, value);
      }
    }, CollabOrigin.LocalManual);
    // The cell hierarchy does not change; restore a valid caret in the first cell.
    editor.select(editor.start(firstParagraphPath));
    return true;
  });
}
