import { createEditor, Element, Node } from 'slate';
import { withReact } from 'slate-react';
import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData, yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { canReplaceTextRange, convertSiblingSelection, deleteSiblingSelection, resolveSiblingSelection } from '../structural-selection';

function block(type: BlockType, text: string, children: Element[] = [], data = {}): Element {
  return { type, data, children: [{ type: YjsEditorKey.text, children: [{ text }] }, ...children] } as Element;
}

function setup(nodes: Element[]) {
  const doc = withTestingYDoc('structural-selection');
  slateContentInsertToYData('structural-selection', 0, nodes, doc);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));
  editor.connect();
  return { editor, doc, dispose: () => { editor.disconnect(); doc.destroy(); } };
}

it('refuses partial nested text ranges and ancestor/descendant block IDs without mutation', () => {
  const f = setup([block(BlockType.ToggleListBlock, 'parent', [block(BlockType.Paragraph, 'child')]), block(BlockType.Paragraph, 'other')]);
  try {
    const parent = f.editor.children[0] as Element;
    const child = parent.children[1] as Element;
    const before = JSON.stringify(f.editor.children);
    f.editor.select({ anchor: { path: [0, 0, 0], offset: 1 }, focus: { path: [0, 1, 0, 0], offset: 2 } });
    expect(canReplaceTextRange(f.editor)).toBe(false);
    expect(resolveSiblingSelection(f.editor, [parent.blockId!, child.blockId!])).toBeNull();
    expect(deleteSiblingSelection(f.editor, [parent.blockId!, child.blockId!])).toBe(false);
    expect(JSON.stringify(f.editor.children)).toBe(before);
  } finally { f.dispose(); }
});

it('converts contiguous mixed leaf siblings in document order with one undo and stable IDs', () => {
  const f = setup([block(BlockType.Paragraph, 'first'), block(BlockType.BulletedListBlock, 'second'), block(BlockType.Paragraph, 'keep')]);
  try {
    const ids = f.editor.children.map((node) => (node as Element).blockId!);
    expect(convertSiblingSelection(f.editor, [ids[1], ids[0]], BlockType.HeadingBlock, { level: 2 })).toBe(true);
    expect(f.editor.children.map((node) => (node as Element).blockId)).toEqual(ids);
    expect(f.editor.children.map((node) => (node as Element).type)).toEqual([BlockType.HeadingBlock, BlockType.HeadingBlock, BlockType.Paragraph]);
    expect(f.editor.children.map(Node.string)).toEqual(['first', 'second', 'keep']);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(f.editor.children.map((node) => (node as Element).type)).toEqual([BlockType.Paragraph, BlockType.BulletedListBlock, BlockType.Paragraph]);
    f.editor.redo();
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
  } finally { f.dispose(); }
});

it('deletes only explicit sibling subtrees and restores them in a single undo', () => {
  const f = setup([block(BlockType.ToggleListBlock, 'parent', [block(BlockType.Paragraph, 'child')]), block(BlockType.Paragraph, 'second'), block(BlockType.Paragraph, 'keep')]);
  try {
    const before = JSON.stringify(f.editor.children);
    const ids = f.editor.children.map((node) => (node as Element).blockId!);
    expect(deleteSiblingSelection(f.editor, [ids[1], ids[0]])).toBe(true);
    expect(f.editor.children.map(Node.string)).toEqual(['keep']);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(JSON.stringify(f.editor.children)).toBe(before);
    f.editor.redo();
    expect(f.editor.children.map(Node.string)).toEqual(['keep']);
  } finally { f.dispose(); }
});

it.each(['missing', 'disjoint', 'duplicate', 'locked', 'parent'] as const)('rejects invalid group conversion: %s', (kind) => {
  const f = setup([block(BlockType.Paragraph, 'first'), block(BlockType.Paragraph, 'second'), block(BlockType.ToggleListBlock, 'third', [block(BlockType.Paragraph, 'child')])]);
  try {
    const ids = f.editor.children.map((node) => (node as Element).blockId!);
    const selected = kind === 'missing' ? [ids[0], 'missing'] : kind === 'disjoint' ? [ids[0], ids[2]] : kind === 'duplicate' ? [ids[0], ids[0]] : kind === 'parent' ? [ids[1], ids[2]] : [ids[0], ids[1]];
    if (kind === 'locked') f.editor.isElementReadOnly = (node) => node.blockId === ids[1];
    const before = JSON.stringify(f.editor.children);
    expect(convertSiblingSelection(f.editor, selected, BlockType.HeadingBlock, { level: 1 })).toBe(false);
    expect(JSON.stringify(f.editor.children)).toBe(before);
    expect(f.editor.undoManager.undoStack).toHaveLength(0);
  } finally { f.dispose(); }
});
