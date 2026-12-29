import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { v5 as uuidv5 } from 'uuid';

import { createInitialDocumentState, mergeDocumentUpdate, readDocumentState } from './document-state.js';

const namespace = '6ba7b812-9dad-11d1-80b4-00c04fd430c8';

test('creates a deterministic AppFlowy-compatible document root with an editable paragraph', () => {
  const documentId = 'c54c402e-bb4a-4fd7-8eba-174d34dd48ad';
  const state = createInitialDocumentState(documentId);
  const { doc } = readDocumentState(state);

  try {
    const document = doc.getMap('data').get('document');
    assert.ok(document instanceof Y.Map);
    const rootId = document.get('page_id');
    assert.equal(rootId, uuidv5('page', documentId));

    const blocks = document.get('blocks');
    const meta = document.get('meta');
    const childrenMap = meta.get('children_map');
    const textMap = meta.get('text_map');
    const root = blocks.get(rootId);
    const paragraphId = childrenMap.get(rootId).get(0);
    const paragraph = blocks.get(paragraphId);

    assert.equal(root.get('ty'), 'page');
    assert.equal(root.get('parent'), '');
    assert.equal(paragraph.get('ty'), 'paragraph');
    assert.equal(paragraph.get('parent'), rootId);
    assert.ok(childrenMap.get(paragraph.get('children')) instanceof Y.Array);
    assert.ok(textMap.get(paragraph.get('external_id')) instanceof Y.Text);
  } finally {
    doc.destroy();
  }
});

test('merges concurrent document updates without dropping either writer', () => {
  const documentId = '3fb14dc3-e4ec-4613-b2e1-9ea88f62c8ca';
  const initialState = createInitialDocumentState(documentId);
  const clientA = new Y.Doc();
  const clientB = new Y.Doc();

  try {
    Y.applyUpdate(clientA, initialState);
    Y.applyUpdate(clientB, initialState);
    const beforeA = Y.encodeStateVector(clientA);
    const beforeB = Y.encodeStateVector(clientB);
    const bodyA = clientA.getText('test-body');
    const bodyB = clientB.getText('test-body');
    bodyA.insert(0, 'alpha');
    bodyB.insert(0, 'beta');

    const afterA = mergeDocumentUpdate(initialState, Y.encodeStateAsUpdate(clientA, beforeA), beforeA);
    const afterB = mergeDocumentUpdate(afterA.docState, Y.encodeStateAsUpdate(clientB, beforeB), beforeB);
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, afterB.docState);

    try {
      assert.equal(reopened.getText('test-body').toString().length, 9);
      assert.ok(reopened.getText('test-body').toString().includes('alpha'));
      assert.ok(reopened.getText('test-body').toString().includes('beta'));
      const clientAfterSync = new Y.Doc();
      Y.applyUpdate(clientAfterSync, Y.encodeStateAsUpdate(clientB));
      Y.applyUpdate(clientAfterSync, afterB.missingUpdate);
      assert.ok(clientAfterSync.getText('test-body').toString().includes('alpha'));
      assert.ok(clientAfterSync.getText('test-body').toString().includes('beta'));
      clientAfterSync.destroy();
    } finally {
      reopened.destroy();
    }
  } finally {
    clientA.destroy();
    clientB.destroy();
  }
});
