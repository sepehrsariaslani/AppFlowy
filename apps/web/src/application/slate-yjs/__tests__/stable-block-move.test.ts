import { createEditor, Element, Node } from 'slate';
import { withReact } from 'slate-react';
import * as Y from 'yjs';
import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData, yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { moveSiblingRange } from '@/application/slate-yjs/utils/move-sibling-range';
import { getBlock, getChildrenArray, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { captureBlockDrag, handleBlockDrop } from '@/components/editor/components/drag-drop/handleBlockDrop';

function block(text: string, children: Element[] = [], type = BlockType.Paragraph): Element {
  return { type, data: {}, children: [
    { type: YjsEditorKey.text, children: [{ text, bold: true }] }, ...children,
  ] } as Element;
}
function setup(nodes = [block('one'), block('two', [block('child')], BlockType.ToggleListBlock), block('three'), block('four')]) {
  const doc = withTestingYDoc('page');
  const ids = slateContentInsertToYData('page', 0, nodes, doc);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));
  editor.connect();
  return { doc, ids, editor, dispose() { editor.disconnect(); editor.undoManager.destroy(); doc.destroy(); } };
}
const order = (editor: ReturnType<typeof setup>['editor']) => editor.children.map((node) => (node as Element).blockId);

it('moves a mixed contiguous group with stable block, child, relation and text identities and one history item', () => {
  const f = setup();
  try {
    const [one, two, three, four] = f.ids;
    const root = f.editor.sharedRoot;
    const original = getBlock(two, root);
    const relation = original.get(YjsEditorKey.block_children);
    const child = getChildrenArray(relation, root).get(0);
    const text = getText(original.get(YjsEditorKey.block_external_id), root);
    const snapshot = captureBlockDrag(f.editor, [two, one])!;
    expect(snapshot.ids).toEqual([one, two]);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: two, targetBlockId: four, edge: 'bottom', snapshot })).toBe(true);
    expect(order(f.editor)).toEqual([three, four, one, two]);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
    expect(getBlock(two, root)).toBe(original);
    expect(getChildrenArray(relation, root).get(0)).toBe(child);
    expect(getText(original.get(YjsEditorKey.block_external_id), root)).toBe(text);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(order(f.editor)).toEqual(f.ids);
    f.editor.redo();
    expect(order(f.editor)).toEqual([three, four, one, two]);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
  } finally { f.dispose(); }
});

it('moves across text containers without copying the nested block and restores the original parent on undo', () => {
  const f = setup([block('left', [block('moving'), block('stay')], BlockType.ToggleListBlock),
    block('right', [block('target')], BlockType.ToggleListBlock)]);
  try {
    const [left, right] = f.ids;
    const root = f.editor.sharedRoot;
    const moving = getChildrenArray(getBlock(left, root).get(YjsEditorKey.block_children), root).get(0);
    const target = getChildrenArray(getBlock(right, root).get(YjsEditorKey.block_children), root).get(0);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: moving, targetBlockId: target, edge: 'top' })).toBe(true);
    expect(getBlock(moving, root).get(YjsEditorKey.block_parent)).toBe(right);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
    f.editor.undo();
    expect(getBlock(moving, root).get(YjsEditorKey.block_parent)).toBe(left);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
  } finally { f.dispose(); }
});

it.each(['locked', 'readonly', 'stale', 'disjoint', 'cycle', 'different-editor', 'noop'] as const)('rejects %s without changing the model', (kind) => {
  const f = setup();
  const other = setup();
  try {
    const [one, two, three, four] = f.ids;
    let snapshot = captureBlockDrag(f.editor, [one, two])!;
    let target = four;
    if (kind === 'locked') f.editor.isElementReadOnly = (node) => node.blockId === two;
    if (kind === 'readonly') f.editor.readOnly = true;
    if (kind === 'stale') snapshot = { ...snapshot, signature: 'outdated' };
    if (kind === 'different-editor') snapshot = { ...snapshot, owner: other.editor };
    if (kind === 'disjoint') snapshot = { ...snapshot, ids: [one, three] };
    if (kind === 'cycle') target = getChildrenArray(getBlock(two, f.editor.sharedRoot).get(YjsEditorKey.block_children), f.editor.sharedRoot).get(0);
    if (kind === 'noop') target = three;
    const before = Y.encodeStateAsUpdate(f.doc);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: one, targetBlockId: target,
      edge: kind === 'noop' ? 'top' : 'bottom', snapshot })).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(order(f.editor)).toEqual(f.ids);
    expect(f.editor.undoManager.undoStack).toHaveLength(0);
  } finally { f.dispose(); other.dispose(); }
});

it('projects a peer reorder through the actual Yjs observer without changing the selected text identity', () => {
  const f = setup();
  const peer = new Y.Doc();
  try {
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const peerRoot = peer.getMap(YjsEditorKey.data_section) as typeof f.editor.sharedRoot;
    const [one, two, three, four] = f.ids;
    f.editor.select({ path: [0, 0, 0], offset: 1 });
    const vector = Y.encodeStateVector(f.doc);
    expect(moveSiblingRange(peerRoot, { sourceIds: [one, two], sourceParentId: 'page', sourceIndex: 0,
      targetId: four, edge: 'bottom' })).toBe(true);
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer, vector));
    expect(order(f.editor)).toEqual([three, four, one, two]);
    expect(f.editor.children).toEqual(yDocToSlateContent(f.doc)?.children);
    expect(f.editor.selection?.anchor.path).toEqual([2, 0, 0]);
    expect(Node.string(f.editor.children[2])).toBe('one');
  } finally { peer.destroy(); f.dispose(); }
});

it('refuses a move when the document relation graph is already inconsistent', () => {
  const f = setup();
  try {
    const root = f.editor.sharedRoot;
    const [one, two, , four] = f.ids;
    const parent = getBlock('page', root);
    const children = getChildrenArray(parent.get(YjsEditorKey.block_children), root);
    // Duplicate a relation without changing the existing rendered block set.
    f.doc.transact(() => children.push([one]), 'corrupt-peer');
    const before = Y.encodeStateAsUpdate(f.doc);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: two, targetBlockId: four, edge: 'bottom' })).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.dispose(); }
});

it('refuses a drop when moving the only child out of a column would empty its layout', () => {
  const f = setup([block('', [block('only')], BlockType.ColumnBlock), block('target')]);
  try {
    const root = f.editor.sharedRoot;
    const [column, target] = f.ids;
    const child = getChildrenArray(getBlock(column, root).get(YjsEditorKey.block_children), root).get(0);
    const before = Y.encodeStateAsUpdate(f.doc);
    expect(handleBlockDrop({ editor: f.editor, sourceBlockId: child, targetBlockId: target, edge: 'bottom' })).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  } finally { f.dispose(); }
});
