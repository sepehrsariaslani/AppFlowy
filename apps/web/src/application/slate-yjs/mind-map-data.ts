import * as Y from 'yjs';
import { v4 as uuidv4 } from 'uuid';

import type { YSharedRoot } from '@/application/types';

export const MIND_MAPS_ROOT_KEY = 'hambaftMindMapsV1';
export const MIND_MAP_MAX_NODES = 250;
export const MIND_MAP_MAX_EDGES = 500;
export const MIND_MAP_NODE_WIDTH = 240;
export const MIND_MAP_NODE_HEIGHT = 96;

export type MindMapNodeShape = 'process' | 'start' | 'data';
export type MindMapViewport = { x: number; y: number; scale: number };
export type MindMapNode = {
  id: string;
  text: string;
  x: number;
  y: number;
  shape: MindMapNodeShape;
};
export type MindMapEdge = { id: string; from: string; to: string };
export type MindMapSnapshot = {
  nodes: MindMapNode[];
  edges: MindMapEdge[];
  viewport?: MindMapViewport;
};

export type MindMapStore = Y.Map<unknown>;

function isYMap(value: unknown): value is Y.Map<unknown> {
  return value instanceof Y.Map;
}

function nodeMap(store: MindMapStore) {
  const value = store.get('nodes');

  return isYMap(value) ? value : undefined;
}

function edgeMap(store: MindMapStore) {
  const value = store.get('edges');

  return isYMap(value) ? value : undefined;
}

function viewportMap(store: MindMapStore) {
  const value = store.get('viewport');

  return isYMap(value) ? value : undefined;
}

function validShape(value: unknown): MindMapNodeShape {
  return value === 'start' || value === 'data' ? value : 'process';
}

function finiteCoordinate(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(-10000, Math.min(10000, value)) : fallback;
}

function createNodeMap({
  id,
  text = '',
  x,
  y,
  shape = 'process',
}: {
  id: string;
  text?: string;
  x: number;
  y: number;
  shape?: MindMapNodeShape;
}) {
  const node = new Y.Map<unknown>();
  const label = new Y.Text();

  if (text) label.insert(0, text.slice(0, 2000));
  node.set('id', id);
  node.set('text', label);
  node.set('x', x);
  node.set('y', y);
  node.set('shape', shape);
  return node;
}

function createEdgeMap(id: string, from: string, to: string) {
  const edge = new Y.Map<unknown>();

  edge.set('id', id);
  edge.set('from', from);
  edge.set('to', to);
  return edge;
}

function transact<T>(store: MindMapStore, operation: () => T): T {
  const doc = store.doc;

  if (!doc) return operation();
  let result!: T;

  doc.transact(() => {
    result = operation();
  }, 'hambaft-mind-map');
  return result;
}

export function getMindMapStore(sharedRoot: YSharedRoot, blockId: string): MindMapStore | undefined {
  const root = (sharedRoot as Y.Map<unknown>).get(MIND_MAPS_ROOT_KEY);

  if (!isYMap(root)) return undefined;
  const store = root.get(blockId);

  return isYMap(store) ? store : undefined;
}

/** Creates the Yjs-backed editable tree for one HtmlEmbedBlock exactly once. */
export function initializeMindMapStore(sharedRoot: YSharedRoot, blockId: string): MindMapStore {
  let result: MindMapStore | undefined;
  const dynamicSharedRoot = sharedRoot as Y.Map<unknown>;
  const doc = sharedRoot.doc;
  const initialize = () => {
    let root = dynamicSharedRoot.get(MIND_MAPS_ROOT_KEY) as Y.Map<unknown> | undefined;

    if (!isYMap(root)) {
      const createdRoot = new Y.Map<unknown>();

      dynamicSharedRoot.set(MIND_MAPS_ROOT_KEY, createdRoot);
      root = createdRoot;
    }

    const existing = root.get(blockId);

    if (isYMap(existing)) {
      result = existing;
      return;
    }

    const store = new Y.Map<unknown>();
    const nodes = new Y.Map<unknown>();
    const edges = new Y.Map<unknown>();
    const viewport = new Y.Map<unknown>();
    const rootId = uuidv4();

    nodes.set(rootId, createNodeMap({ id: rootId, x: 640, y: 72, shape: 'start' }));
    store.set('version', 1);
    store.set('rootId', rootId);
    store.set('nodes', nodes);
    store.set('edges', edges);
    store.set('viewport', viewport);
    root.set(blockId, store);
    result = store;
  };

  if (doc) doc.transact(initialize, 'hambaft-mind-map-init');
  else initialize();
  if (!result) throw new Error('Mind map data could not be initialized');
  return result;
}

export function readMindMapSnapshot(store: MindMapStore): MindMapSnapshot {
  const nodesMap = nodeMap(store);
  const edgesMap = edgeMap(store);
  const viewportValues = viewportMap(store);
  const nodes: MindMapNode[] = [];

  nodesMap?.forEach((value, id) => {
    if (!isYMap(value) || nodes.length >= MIND_MAP_MAX_NODES) return;
    const text = value.get('text');

    nodes.push({
      id,
      text: text instanceof Y.Text ? text.toString().slice(0, 2000) : '',
      x: finiteCoordinate(value.get('x')),
      y: finiteCoordinate(value.get('y')),
      shape: validShape(value.get('shape')),
    });
  });

  const ids = new Set(nodes.map((node) => node.id));
  const edges: MindMapEdge[] = [];

  edgesMap?.forEach((value, id) => {
    if (!isYMap(value) || edges.length >= MIND_MAP_MAX_EDGES) return;
    const from = value.get('from');
    const to = value.get('to');

    if (typeof from === 'string' && typeof to === 'string' && from !== to && ids.has(from) && ids.has(to)) {
      edges.push({ id, from, to });
    }
  });

  const rawScale = viewportValues?.get('scale');
  const scale =
    typeof rawScale === 'number' && Number.isFinite(rawScale) ? Math.max(0.2, Math.min(2, rawScale)) : undefined;
  const x = finiteCoordinate(viewportValues?.get('x'));
  const y = finiteCoordinate(viewportValues?.get('y'));

  return {
    nodes,
    edges,
    viewport: scale === undefined ? undefined : { x, y, scale },
  };
}

export function getMindMapNodeText(store: MindMapStore, nodeId: string): Y.Text | undefined {
  const node = nodeMap(store)?.get(nodeId);
  const text = isYMap(node) ? node.get('text') : undefined;

  return text instanceof Y.Text ? text : undefined;
}

export function setMindMapNodeText(store: MindMapStore, nodeId: string, nextValue: string) {
  const text = getMindMapNodeText(store, nodeId);

  if (!text) return false;
  const next = nextValue.slice(0, 2000);
  const current = text.toString();
  if (current === next) return true;

  let prefix = 0;
  const sharedLength = Math.min(current.length, next.length);

  while (prefix < sharedLength && current.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix += 1;
  let suffix = 0;

  while (
    suffix < current.length - prefix &&
    suffix < next.length - prefix &&
    current.charCodeAt(current.length - suffix - 1) === next.charCodeAt(next.length - suffix - 1)
  ) {
    suffix += 1;
  }

  transact(store, () => {
    const removeLength = current.length - prefix - suffix;

    if (removeLength > 0) text.delete(prefix, removeLength);
    const insert = next.slice(prefix, next.length - suffix);

    if (insert) text.insert(prefix, insert);
  });
  return true;
}

function connectedChildren(edges: Y.Map<unknown>, parentId: string) {
  let count = 0;

  edges.forEach((value) => {
    if (isYMap(value) && value.get('from') === parentId) count += 1;
  });
  return count;
}

export function addMindMapNode(
  store: MindMapStore,
  options: { parentId?: string; shape?: MindMapNodeShape } = {}
): string | undefined {
  const nodes = nodeMap(store);
  const edges = edgeMap(store);

  if (!nodes || !edges || nodes.size >= MIND_MAP_MAX_NODES) return undefined;
  const id = uuidv4();
  const parent = options.parentId ? nodes.get(options.parentId) : undefined;

  if (isYMap(parent) && edges.size >= MIND_MAP_MAX_EDGES) return undefined;
  let x = 640 + (nodes.size - 1) * 280;
  let y = 72;

  if (isYMap(parent)) {
    const siblingIndex = connectedChildren(edges, options.parentId!);
    const distance = Math.ceil(siblingIndex / 2) * 280;
    const xOffset = siblingIndex === 0 ? 0 : siblingIndex % 2 === 1 ? distance : -distance;
    x = finiteCoordinate(parent.get('x')) + xOffset;
    y = finiteCoordinate(parent.get('y')) + 156;
  }

  transact(store, () => {
    nodes.set(id, createNodeMap({ id, x, y, shape: options.shape }));
    if (isYMap(parent)) {
      const edgeId = uuidv4();

      edges.set(edgeId, createEdgeMap(edgeId, options.parentId!, id));
    } else if (typeof store.get('rootId') !== 'string') store.set('rootId', id);
  });
  return id;
}

export function addMindMapEdge(store: MindMapStore, from: string, to: string): string | undefined {
  const nodes = nodeMap(store);
  const edges = edgeMap(store);

  if (!nodes?.has(from) || !nodes.has(to) || from === to || !edges || edges.size >= MIND_MAP_MAX_EDGES) return undefined;
  let existing = false;

  edges.forEach((value) => {
    if (isYMap(value) && value.get('from') === from && value.get('to') === to) existing = true;
  });
  if (existing) return undefined;
  const id = uuidv4();

  transact(store, () => edges.set(id, createEdgeMap(id, from, to)));
  return id;
}

export function removeMindMapNode(store: MindMapStore, nodeId: string) {
  const nodes = nodeMap(store);
  const edges = edgeMap(store);

  if (!nodes?.has(nodeId)) return false;
  transact(store, () => {
    nodes.delete(nodeId);
    edges?.forEach((value, id) => {
      if (isYMap(value) && (value.get('from') === nodeId || value.get('to') === nodeId)) edges.delete(id);
    });
    if (store.get('rootId') === nodeId) store.delete('rootId');
  });
  return true;
}

export function removeMindMapEdge(store: MindMapStore, edgeId: string) {
  const edges = edgeMap(store);

  if (!edges?.has(edgeId)) return false;
  transact(store, () => edges.delete(edgeId));
  return true;
}

export function updateMindMapNode(
  store: MindMapStore,
  nodeId: string,
  update: Partial<Pick<MindMapNode, 'x' | 'y' | 'shape'>>
) {
  const node = nodeMap(store)?.get(nodeId);

  if (!isYMap(node)) return false;
  transact(store, () => {
    if (update.x !== undefined) node.set('x', finiteCoordinate(update.x));
    if (update.y !== undefined) node.set('y', finiteCoordinate(update.y));
    if (update.shape !== undefined) node.set('shape', validShape(update.shape));
  });
  return true;
}

export function updateMindMapViewport(store: MindMapStore, viewport: MindMapViewport) {
  const values = viewportMap(store);

  if (!values || !Number.isFinite(viewport.x) || !Number.isFinite(viewport.y) || !Number.isFinite(viewport.scale))
    return false;
  transact(store, () => {
    values.set('x', finiteCoordinate(viewport.x));
    values.set('y', finiteCoordinate(viewport.y));
    values.set('scale', Math.max(0.2, Math.min(2, viewport.scale)));
  });
  return true;
}

/** Copy mind-map Yjs content when AppFlowy clones an embed block to a new ID. */
export function cloneMindMapStore(sharedRoot: YSharedRoot, sourceBlockId: string, targetBlockId: string) {
  const source = getMindMapStore(sharedRoot, sourceBlockId);
  const root = (sharedRoot as Y.Map<unknown>).get(MIND_MAPS_ROOT_KEY);

  if (!source || !isYMap(root)) return false;
  let copy: MindMapStore | undefined;

  transact(source, () => {
    copy = new Y.Map<unknown>();
    const sourceNodes = nodeMap(source);
    const sourceEdges = edgeMap(source);
    const sourceViewport = viewportMap(source);
    const copiedNodes = new Y.Map<unknown>();
    const copiedEdges = new Y.Map<unknown>();
    const copiedViewport = new Y.Map<unknown>();

    sourceNodes?.forEach((value, id) => {
      if (!isYMap(value)) return;
      const text = value.get('text');
      const clonedText = new Y.Text();

      if (text instanceof Y.Text && text.length > 0) clonedText.applyDelta(text.toDelta());
      const cloned = new Y.Map<unknown>();

      cloned.set('id', id);
      cloned.set('text', clonedText);
      cloned.set('x', finiteCoordinate(value.get('x')));
      cloned.set('y', finiteCoordinate(value.get('y')));
      cloned.set('shape', validShape(value.get('shape')));
      copiedNodes.set(id, cloned);
    });
    sourceEdges?.forEach((value, id) => {
      if (!isYMap(value)) return;
      copiedEdges.set(id, createEdgeMap(id, String(value.get('from') ?? ''), String(value.get('to') ?? '')));
    });
    sourceViewport?.forEach((value, key) => copiedViewport.set(key, value));
    copy.set('version', 1);
    copy.set('rootId', source.get('rootId'));
    copy.set('nodes', copiedNodes);
    copy.set('edges', copiedEdges);
    copy.set('viewport', copiedViewport);
  });
  if (!copy) return false;
  const doc = sharedRoot.doc;

  if (doc) doc.transact(() => root.set(targetBlockId, copy), 'hambaft-mind-map-copy');
  else root.set(targetBlockId, copy);
  return true;
}

export function deleteMindMapStore(sharedRoot: YSharedRoot, blockId: string) {
  const dynamicSharedRoot = sharedRoot as Y.Map<unknown>;
  const root = dynamicSharedRoot.get(MIND_MAPS_ROOT_KEY);

  if (!isYMap(root) || !root.has(blockId)) return false;
  const doc = sharedRoot.doc;

  if (doc) doc.transact(() => root.delete(blockId), 'hambaft-mind-map-delete');
  else root.delete(blockId);
  if (root.size === 0) dynamicSharedRoot.delete(MIND_MAPS_ROOT_KEY);
  return true;
}
