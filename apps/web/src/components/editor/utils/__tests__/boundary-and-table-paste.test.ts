import { createEditor, Element, Node } from 'slate';
import { withReact } from 'slate-react';

import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { CustomEditor } from '@/application/slate-yjs/command';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { withPlugins } from '@/components/editor/plugins';
import { parseClipboardHTMLTable, parseTableTSV } from '../paste-table-cells';

jest.mock('@/components/editor/parsers/html-parser', () => ({ parseHTML: jest.fn() }));
jest.mock('@/components/editor/parsers/markdown-parser', () => ({ parseMarkdown: jest.fn() }));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: jest.fn() } }));

function paragraph(text: string, children: Element[] = []) {
  return { type: BlockType.Paragraph, data: {},
    children: [{ type: YjsEditorKey.text, children: [{ text }] }, ...children] } as Element;
}

function setup(table = false, nested = false) {
  const doc = withTestingYDoc('page');
  const base = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));
  const editor = withPlugins(base) as typeof base;
  if (table) CustomEditor.createSimpleTable(editor, 'page', 2, 2);
  else slateContentInsertToYData('page', 0, [paragraph('first', nested ? [paragraph('child')] : []), paragraph('second')], doc);
  editor.connect();
  editor.undoManager.clear();
  return { editor, dispose: () => { editor.disconnect(); doc.destroy(); } };
}

function clipboard(text: string, html = '') {
  return { files: [], getData: (type: string) => type === 'text/plain' ? text : type === 'text/html' ? html : '' } as unknown as DataTransfer;
}

function cellValues(editor: ReturnType<typeof setup>['editor']) {
  const table = editor.children[0] as Element;
  return table.children.map((row) => (row as Element).children.map(Node.string));
}

it.each(['forward', 'backward'] as const)('protects the locked neighboring block on %s deletion', (direction) => {
  const f = setup();
  try {
    const locked = (f.editor.children[direction === 'forward' ? 1 : 0] as Element).blockId;
    f.editor.isElementReadOnly = (node) => node.blockId === locked;
    f.editor.select(direction === 'forward' ? f.editor.end([0]) : f.editor.start([1]));
    const before = JSON.stringify(f.editor.children);
    if (direction === 'forward') f.editor.deleteForward('character');
    else f.editor.deleteBackward('character');
    expect(JSON.stringify(f.editor.children)).toBe(before);
    expect(f.editor.undoManager.undoStack).toHaveLength(0);
  } finally { f.dispose(); }
});

it('does not merge a neighboring subtree on Backspace', () => {
  const f = setup(false, true);
  try {
    f.editor.select(f.editor.start([1]));
    const before = JSON.stringify(f.editor.children);
    f.editor.deleteBackward('character');
    expect(JSON.stringify(f.editor.children)).toBe(before);
  } finally { f.dispose(); }
});

it('still merges two editable leaf siblings with one undo', () => {
  const f = setup();
  try {
    f.editor.select(f.editor.end([0]));
    f.editor.deleteForward('character');
    expect(f.editor.children.map(Node.string)).toEqual(['firstsecond']);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(f.editor.children.map(Node.string)).toEqual(['first', 'second']);
  } finally { f.dispose(); }
});

it('fills the whole TSV rectangle, preserving blank cells and whitespace, in one undo/redo', () => {
  const f = setup(true);
  try {
    f.editor.select(f.editor.start([0, 0, 0, 0]));
    f.editor.insertData(clipboard('سلام\t  B  \r\n\tD'));
    expect(cellValues(f.editor)).toEqual([['سلام', '  B  '], ['', 'D']]);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(cellValues(f.editor)).toEqual([['', ''], ['', '']]);
    f.editor.redo();
    expect(cellValues(f.editor)).toEqual([['سلام', '  B  '], ['', 'D']]);
  } finally { f.dispose(); }
});

it.each(['locked', 'overflow', 'ragged', 'merged-html'] as const)('consumes an invalid table paste without partial writes: %s', (kind) => {
  const f = setup(true);
  try {
    f.editor.select(f.editor.start([0, 0, 0, 0]));
    if (kind === 'locked') {
      const locked = (Node.get(f.editor, [0, 1, 1]) as Element).blockId;
      f.editor.isElementReadOnly = (node) => node.blockId === locked;
    }
    const before = JSON.stringify(f.editor.children);
    f.editor.insertData(kind === 'merged-html'
      ? clipboard('', '<table><tr><td colspan="2">A</td></tr></table>')
      : clipboard(kind === 'overflow' ? 'A\tB\tC' : kind === 'ragged' ? 'A\tB\nC' : 'A\tB\nC\tD'));
    expect(JSON.stringify(f.editor.children)).toBe(before);
    expect(f.editor.undoManager.undoStack).toHaveLength(0);
  } finally { f.dispose(); }
});

it('preserves HTML cell tabs/newlines and rejects spanning cells', () => {
  expect(parseTableTSV(' A \t\r\n\t B \r\n')).toEqual([[' A ', ''], ['', ' B ']]);
  expect(parseClipboardHTMLTable('<table><tr><td>A\tB</td><td>\nC</td></tr></table>')).toEqual([['A\tB', '\nC']]);
  expect(parseClipboardHTMLTable('<table><tr><td rowspan="2">A</td></tr></table>')).toBeNull();
});
