import * as Y from 'yjs';
import { validate as uuidValidate, v5 as uuidv5 } from 'uuid';

const UUID_NAMESPACE_OID = '6ba7b812-9dad-11d1-80b4-00c04fd430c8';
const RUST_NANOID_SAFE_ALPHABET = '_-0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function deterministicId(documentId, role) {
  const namespace = uuidValidate(documentId) ? documentId : uuidv5(documentId, UUID_NAMESPACE_OID);
  return uuidv5(role, namespace);
}

function deterministicNanoId(documentId, role) {
  const hex = deterministicId(documentId, role).replaceAll('-', '');
  let value = '';
  for (let index = 0; index < 10; index += 1) {
    value += RUST_NANOID_SAFE_ALPHABET[Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16) & 0x3f];
  }
  return value;
}

export function createInitialDocumentState(documentId) {
  if (!uuidValidate(documentId)) throw new TypeError('Document id must be a UUID');

  const rootId = deterministicId(documentId, 'page');
  const paragraphId = deterministicNanoId(documentId, 'block');
  const paragraphChildrenId = deterministicNanoId(documentId, 'children');
  const paragraphTextId = deterministicNanoId(documentId, 'text');
  const doc = new Y.Doc({ guid: documentId });

  try {
    doc.transact(() => {
      const sharedRoot = doc.getMap('data');
      const document = new Y.Map();
      const blocks = new Y.Map();
      const meta = new Y.Map();
      const childrenMap = new Y.Map();
      const textMap = new Y.Map();
      const pageBlock = new Y.Map();
      const paragraphBlock = new Y.Map();
      const pageChildren = new Y.Array();

      sharedRoot.set('document', document);
      document.set('page_id', rootId);
      document.set('blocks', blocks);
      document.set('meta', meta);
      meta.set('children_map', childrenMap);
      meta.set('text_map', textMap);

      pageBlock.set('id', rootId);
      pageBlock.set('ty', 'page');
      pageBlock.set('children', rootId);
      pageBlock.set('external_id', rootId);
      pageBlock.set('external_type', 'text');
      pageBlock.set('data', '');
      pageBlock.set('parent', '');
      blocks.set(rootId, pageBlock);

      paragraphBlock.set('id', paragraphId);
      paragraphBlock.set('ty', 'paragraph');
      paragraphBlock.set('children', paragraphChildrenId);
      paragraphBlock.set('external_id', paragraphTextId);
      paragraphBlock.set('external_type', 'text');
      paragraphBlock.set('data', '{}');
      paragraphBlock.set('parent', rootId);
      blocks.set(paragraphId, paragraphBlock);

      pageChildren.push([paragraphId]);
      childrenMap.set(rootId, pageChildren);
      childrenMap.set(paragraphChildrenId, new Y.Array());
      textMap.set(rootId, new Y.Text());
      textMap.set(paragraphTextId, new Y.Text());
    }, 'hambaft-core-initial-document');

    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

export function readDocumentState(docState) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, docState);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Document state is incomplete');
    return {
      doc,
      stateVector: Y.encodeStateVector(doc),
    };
  } catch (error) {
    doc.destroy();
    throw error;
  }
}

export function mergeDocumentUpdate(currentState, incomingUpdate, beforeStateVector) {
  const { doc } = readDocumentState(currentState);
  try {
    if (incomingUpdate.byteLength > 0) Y.applyUpdate(doc, incomingUpdate);
    if (doc.store.pendingStructs || doc.store.pendingDs) throw new Error('Document update is incomplete');
    return {
      docState: Y.encodeStateAsUpdate(doc),
      stateVector: Y.encodeStateVector(doc),
      missingUpdate: Y.encodeStateAsUpdate(doc, beforeStateVector),
    };
  } finally {
    doc.destroy();
  }
}

export function extractDocumentPlainText(docState) {
  const { doc } = readDocumentState(docState);
  try {
    const root = doc.getMap('data').get('document');
    if (!(root instanceof Y.Map)) return '';
    const blocks = root.get('blocks');
    const meta = root.get('meta');
    const childrenMap = meta instanceof Y.Map ? meta.get('children_map') : undefined;
    const textMap = meta instanceof Y.Map ? meta.get('text_map') : undefined;
    if (!(blocks instanceof Y.Map) || !(childrenMap instanceof Y.Map) || !(textMap instanceof Y.Map)) return '';

    const paragraphs = [];
    const visited = new Set();
    const pending = [root.get('page_id')];
    while (pending.length > 0) {
      const blockId = pending.pop();
      if (typeof blockId !== 'string' || visited.has(blockId)) continue;
      visited.add(blockId);
      const block = blocks.get(blockId);
      if (!(block instanceof Y.Map)) continue;
      const type = block.get('ty');
      const externalId = block.get('external_id');
      const externalType = block.get('external_type');
      if (type !== 'page' && externalType === 'text' && typeof externalId === 'string') {
        const text = textMap.get(externalId);
        if (text instanceof Y.Text) paragraphs.push(text.toString());
      }
      const childrenId = block.get('children');
      const children = typeof childrenId === 'string' ? childrenMap.get(childrenId) : undefined;
      if (children instanceof Y.Array) {
        const childIds = children.toArray();
        for (let index = childIds.length - 1; index >= 0; index -= 1) pending.push(childIds[index]);
      }
    }

    return paragraphs.join('');
  } finally {
    doc.destroy();
  }
}
