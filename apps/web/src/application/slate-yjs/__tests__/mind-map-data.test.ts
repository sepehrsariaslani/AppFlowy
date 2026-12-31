import * as Y from 'yjs';

import type { YSharedRoot } from '@/application/types';
import {
  addMindMapEdge,
  addMindMapNode,
  cloneMindMapStore,
  deleteMindMapStore,
  getMindMapStore,
  initializeMindMapStore,
  readMindMapSnapshot,
  removeMindMapNode,
  setMindMapNodeText,
  updateMindMapViewport,
} from '@/application/slate-yjs/mind-map-data';

function createRoot(doc = new Y.Doc()) {
  return { doc, root: doc.getMap('root') as YSharedRoot };
}

it('creates editable boxes, branches, and independent directed links in the document Yjs state', () => {
  const { root } = createRoot();
  const store = initializeMindMapStore(root, 'mind-map-block');
  const initial = readMindMapSnapshot(store);
  const rootNode = initial.nodes[0];
  const branch = addMindMapNode(store, { parentId: rootNode.id });
  const freeNode = addMindMapNode(store);

  expect(rootNode.shape).toBe('start');
  expect(branch).toBeDefined();
  expect(freeNode).toBeDefined();
  expect(addMindMapEdge(store, rootNode.id, freeNode!)).toBeDefined();
  expect(addMindMapEdge(store, rootNode.id, freeNode!)).toBeUndefined();
  expect(setMindMapNodeText(store, branch!, 'شاخهٔ نخست')).toBe(true);
  expect(readMindMapSnapshot(store)).toEqual(
    expect.objectContaining({
      nodes: expect.arrayContaining([expect.objectContaining({ id: branch, text: 'شاخهٔ نخست' })]),
      edges: expect.arrayContaining([expect.objectContaining({ from: rootNode.id, to: branch })]),
    })
  );
});

it('keeps text, positions, shapes, links, and viewport through a Yjs update round trip', () => {
  const { doc, root } = createRoot();
  const store = initializeMindMapStore(root, 'mind-map-block');
  const rootId = readMindMapSnapshot(store).nodes[0].id;
  const childId = addMindMapNode(store, { parentId: rootId, shape: 'data' })!;

  setMindMapNodeText(store, childId, 'Data store');
  updateMindMapViewport(store, { x: -82, y: 43, scale: 0.75 });
  const secondDoc = new Y.Doc();

  Y.applyUpdate(secondDoc, Y.encodeStateAsUpdate(doc));
  const secondStore = getMindMapStore(secondDoc.getMap('root') as YSharedRoot, 'mind-map-block');

  expect(secondStore).toBeDefined();
  expect(readMindMapSnapshot(secondStore!)).toEqual(readMindMapSnapshot(store));
});

it('clones a block map independently and removes linked boxes when deleting a node', () => {
  const { root } = createRoot();
  const store = initializeMindMapStore(root, 'source');
  const rootId = readMindMapSnapshot(store).nodes[0].id;
  const childId = addMindMapNode(store, { parentId: rootId })!;

  setMindMapNodeText(store, childId, 'Source text');
  expect(cloneMindMapStore(root, 'source', 'copy')).toBe(true);
  const copied = getMindMapStore(root, 'copy')!;

  setMindMapNodeText(copied, childId, 'Copied text');
  expect(readMindMapSnapshot(store).nodes.find((item) => item.id === childId)?.text).toBe('Source text');
  expect(readMindMapSnapshot(copied).nodes.find((item) => item.id === childId)?.text).toBe('Copied text');
  expect(removeMindMapNode(store, childId)).toBe(true);
  expect(readMindMapSnapshot(store).edges).toHaveLength(0);
  expect(deleteMindMapStore(root, 'copy')).toBe(true);
  expect(getMindMapStore(root, 'copy')).toBeUndefined();
});
