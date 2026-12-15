import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { appendDocumentBlocks, appendNativeBlocks, deleteNativeRootBlock, describeNativeBlock, duplicateNativeRootBlock, exportSimpleMarkdown, findNativePageReferences, moveNativeRootBlock, mutateDocumentBlocks, parseSimpleMarkdown, readDocumentVersion, readSimpleDocumentVersion, readNativeDocument, updateDocumentBlock } from './native-document.js';
import { executeExtended } from './workspace-tools.js';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const pageId = '12345678-1234-4234-8234-123456789aaa';
const versionId = '12345678-1234-4234-8234-123456789bbb';

function fixture() {
  const doc = new Y.Doc();
  const document = new Y.Map();
  doc.getMap('data').set('document', document);
  document.set('page_id', 'root');
  const blocks = new Y.Map();
  const meta = new Y.Map();
  const children = new Y.Map();
  const texts = new Y.Map();
  document.set('blocks', blocks);
  document.set('meta', meta);
  meta.set('children_map', children);
  meta.set('text_map', texts);
  const root = new Y.Map();
  blocks.set('root', root);
  root.set('id', 'root');
  root.set('ty', 'page');
  root.set('children', 'root');
  children.set('root', new Y.Array());
  let writes = 0;
  let writable = true;
  const cloud = async (path, token, options = {}) => {
    if (path.includes('/permission')) return { object_id: pageId, collab_type: 0, can_read: true, can_write: writable };
    if (path.endsWith('/web-update')) {
      writes++;
      Y.applyUpdate(doc, Uint8Array.from(options.body.doc_state));
      return null;
    }
    return { object_id: pageId, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(doc)) };
  };
  return { doc, blocks, children, texts, cloud, writes: () => writes, deny: () => { writable = false; } };
}

test('creates, copies and removes native simple tables while protecting cells', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const args = { page_id: pageId, expected_revision: await revision(), idempotency_key: 'table-create-1',
    rows: [['کالا', 'تعداد'], ['صندلی', '۲']], header_row: true };
  try {
    await assert.rejects(executeExtended('create_simple_table', { ...args, rows: [['الف'], ['ب', 'پ']] }, context), e => e.code === 'VALIDATION_ERROR');
    const result = await executeExtended('create_simple_table', args, context);
    assert.equal(f.blocks.get(result.block_id).get('ty'), 'simple_table');
    assert.equal(JSON.parse(f.blocks.get(result.block_id).get('data')).enable_header_row, true);
    assert.deepEqual(f.children.get(result.block_id).toArray(), result.row_ids);
    assert.deepEqual(f.children.get(result.row_ids[1]).toArray(), result.cell_ids[1]);
    const state = await readNativeDocument(context);
    try {
      const cell = result.cell_ids[1][0], paragraph = describeNativeBlock(state, cell).children[0];
      assert.equal(describeNativeBlock(state, paragraph).text, 'صندلی');
      assert.throws(() => deleteNativeRootBlock(state, paragraph), e => e.code === 'UNSUPPORTED_CAPABILITY');
      assert.throws(() => moveNativeRootBlock(state, cell, null, state.rootId), e => e.code === 'UNSUPPORTED_CAPABILITY');
      const copy = duplicateNativeRootBlock(state, result.block_id, true).block_id;
      const copyRow = describeNativeBlock(state, copy).children[1], copyCell = describeNativeBlock(state, copyRow).children[0];
      assert.equal(describeNativeBlock(state, describeNativeBlock(state, copyCell).children[0]).text, 'صندلی');
      deleteNativeRootBlock(state, copy, true);
      deleteNativeRootBlock(state, result.block_id, true);
      assert.equal(state.rootChildren.length, 0);
    } finally { state.doc.destroy(); }
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('creates editor-compatible columns with bounded blocks and revision checks', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  try {
    const initial = await revision();
    const anchor = (await appendDocumentBlocks(context, [{ type: 'paragraph', text: 'آغاز' }], initial)).block_ids[0];
    const args = { page_id: pageId, after_block_id: anchor, expected_revision: await revision(), idempotency_key: 'columns-create-001',
      columns: [{ blocks: [{ type: 'heading', level: 2, text: 'ستون اول' }] },
        { blocks: [{ type: 'todo_list', checked: true, text: 'کار' }, { type: 'divider' }] }] };
    await assert.rejects(executeExtended('create_column_layout', { ...args, expected_revision: initial }, context), e => e.code === 'VERSION_CONFLICT');
    await assert.rejects(executeExtended('create_column_layout', { ...args, after_block_id: 'missing' }, context), e => e.code === 'VALIDATION_ERROR');
    const result = await executeExtended('create_column_layout', args, context);
    assert.deepEqual(f.children.get('root').toArray(), [anchor, result.block_id]);
    assert.equal(f.blocks.get(result.block_id).get('ty'), 'simple_columns');
    assert.deepEqual(f.children.get(result.block_id).toArray(), result.column_ids);
    for (const [i, id] of result.column_ids.entries()) {
      assert.equal(f.blocks.get(id).get('ty'), 'simple_column');
      assert.deepEqual(JSON.parse(f.blocks.get(id).get('data')), { ratio: 0.5 });
      assert.deepEqual(f.children.get(id).toArray(), result.block_ids[i]);
      for (const blockId of result.block_ids[i]) assert.equal(f.blocks.get(blockId).get('parent'), id);
    }
    const state = await readNativeDocument(context);
    try {
      assert.throws(() => deleteNativeRootBlock(state, result.column_ids[0], true), e => e.code === 'UNSUPPORTED_CAPABILITY');
      assert.throws(() => deleteNativeRootBlock(state, result.block_ids[0][0]), e => e.code === 'UNSUPPORTED_CAPABILITY');
      assert.throws(() => moveNativeRootBlock(state, result.block_ids[0][0], null, state.rootId), e => e.code === 'UNSUPPORTED_CAPABILITY');
      assert.throws(() => moveNativeRootBlock(state, result.column_ids[0], null, state.rootId), e => e.code === 'UNSUPPORTED_CAPABILITY');
      const copy = duplicateNativeRootBlock(state, result.block_id, true).block_id;
      const columns = describeNativeBlock(state, copy).children;
      assert.equal(columns.length, 2);
      assert.notEqual(columns[0], result.column_ids[0]);
      const copiedText = describeNativeBlock(state, describeNativeBlock(state, columns[0]).children[0]);
      assert.equal(copiedText.text, 'ستون اول');
      deleteNativeRootBlock(state, copy, true);
      assert.deepEqual(state.rootChildren.toArray(), [anchor, result.block_id]);
    } finally { state.doc.destroy(); }
    f.deny();
    await assert.rejects(executeExtended('create_column_layout', { ...args, expected_revision: '0'.repeat(64) }, context), e => e.code === 'PERMISSION_DENIED');
    assert.equal(f.writes(), 2);
  } finally { f.doc.destroy(); }
});

test('previews and restores simple historical pages, rejecting stale and formatted versions', async () => {
  const f = fixture();
  let history;
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    if (path.includes('/history/')) { assert.equal(options.binary, true); return history; }
    return f.cloud(path, token, options);
  };
  const storage = {}, context = { cloud, token: 'test', workspaceId, pageId, userId: 'owner', scope: 'read write delete',
    store: { update: async (fn) => fn(storage) } };
  try {
    const state = await readNativeDocument(context);
    const [id] = appendNativeBlocks(state, [{ type: 'paragraph', text: 'نسخه پیشین' }]);
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(state.doc)); state.doc.destroy();
    history = Y.encodeStateAsUpdate(f.doc);
    assert.deepEqual(readSimpleDocumentVersion(history), [{ type: 'paragraph', text: 'نسخه پیشین' }]);
    const preview = () => executeExtended('preview_changes', { operation: 'restore_page_version', page_id: pageId, version_id: versionId }, context);
    const apply = (p) => executeExtended('restore_page_version', { preview_id: p.preview_id, confirm: true, idempotency_key: 'restore-page-1' }, context);
    const stale = await preview();
    f.texts.get(id).insert(0, 'تغییر ');
    await assert.rejects(apply(stale), (e) => e.code === 'VERSION_CONFLICT');
    const changedHistory = await preview(), originalHistory = history;
    history = Y.encodeStateAsUpdate(f.doc);
    await assert.rejects(apply(changedHistory), (e) => e.code === 'VERSION_CONFLICT');
    history = originalHistory;
    const current = await preview();
    await assert.rejects(executeExtended('apply_changes', { preview_id: current.preview_id, confirm: true,
      idempotency_key: 'restore-page-denied' }, { ...context, scope: 'read delete' }), (e) => e.code === 'PERMISSION_DENIED');
    const result = await apply(await preview());
    assert.equal(result.restored, true); assert.equal(result.version_id, versionId);
    assert.equal(f.texts.get(result.block_ids[0]).toString(), 'نسخه پیشین');
    assert.equal(f.blocks.has(id), false);
    const restoredId = result.block_ids[0];
    f.texts.get(restoredId).format(0, 2, { bold: true });
    history = Y.encodeStateAsUpdate(f.doc);
    await assert.rejects(preview(), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
    assert.equal(f.blocks.has(restoredId), true);
  } finally { f.doc.destroy(); }
});

test('creates nested blocks and moves, copies and deletes simple leaves with revision checks', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const insert = async (blocks, extra = {}) => executeExtended('insert_blocks', {
    page_id: pageId, blocks, ...extra, expected_revision: await revision(), idempotency_key: 'nested-insert-1',
  }, context);
  try {
    const [toggle, callout] = (await insert([{ type: 'toggle_list', text: 'عنوان' }, { type: 'callout', text: 'نکته' }])).block_ids;
    const [first, second] = (await insert([{ type: 'paragraph', text: 'اول' }, { type: 'todo_list', text: 'دوم', checked: true }],
      { parent_block_id: toggle })).block_ids;
    assert.deepEqual(f.children.get(toggle).toArray(), [first, second]);
    assert.equal(f.blocks.get(first).get('parent'), toggle);
    assert.equal(JSON.parse(f.blocks.get(callout).get('data')).icon_type, 'icon');
    const copy = await executeExtended('duplicate_block', { page_id: pageId, block_id: second,
      expected_revision: await revision(), idempotency_key: 'nested-copy-1' }, context);
    assert.deepEqual(f.children.get(toggle).toArray(), [first, second, copy.block_id]);
    await executeExtended('move_block', { page_id: pageId, block_id: first, parent_block_id: callout,
      expected_revision: await revision(), idempotency_key: 'nested-move-1' }, context);
    assert.deepEqual(f.children.get(callout).toArray(), [first]);
    assert.equal(f.blocks.get(first).get('parent'), callout);
    await assert.rejects(executeExtended('move_block', { page_id: pageId, block_id: toggle, parent_block_id: toggle,
      expected_revision: await revision(), idempotency_key: 'nested-cycle-1' }, context));
    await assert.rejects(insert([{ type: 'paragraph', text: 'نامعتبر' }], { parent_block_id: first }),
      (error) => error.code === 'UNSUPPORTED_CAPABILITY');
    const stored = {};
    const deleteContext = { ...context, userId: 'owner', store: { update: async (fn) => fn(stored) } };
    const preview = await executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId, block_id: copy.block_id }, deleteContext);
    await executeExtended('delete_block', { preview_id: preview.preview_id, confirm: true, idempotency_key: 'nested-delete-1' }, deleteContext);
    assert.equal(f.blocks.has(copy.block_id), false);
    assert.deepEqual(f.children.get(toggle).toArray(), [second]);
    await assert.rejects(executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId, block_id: toggle }, deleteContext),
      (error) => error.code === 'UNSUPPORTED_CAPABILITY');
  } finally { f.doc.destroy(); }
});

test('previews and replaces only supported document content with current permissions and revision', async () => {
  const f = fixture(), stored = {};
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId, userId: 'owner', scope: 'read write delete',
    store: { update: async (fn) => fn(stored) } };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const preview = () => executeExtended('preview_changes', { operation: 'replace_document_content', page_id: pageId,
    blocks: [{ type: 'heading', level: 2, text: 'عنوان تازه' }] }, context);
  const apply = (id, ctx = context) => executeExtended('replace_document_content', {
    preview_id: id, confirm: true, idempotency_key: 'replace-document-1',
  }, ctx);
  try {
    await executeExtended('append_blocks', { page_id: pageId, blocks: [{ type: 'toggle_list', text: 'قدیمی' }],
      expected_revision: await revision(), idempotency_key: 'append-document-1' }, context);
    const stale = await preview();
    await executeExtended('append_blocks', { page_id: pageId, blocks: [{ type: 'paragraph', text: 'تغییر' }],
      expected_revision: await revision(), idempotency_key: 'append-document-2' }, context);
    await assert.rejects(apply(stale.preview_id), (e) => e.code === 'VERSION_CONFLICT');
    const denied = await preview();
    await assert.rejects(apply(denied.preview_id, { ...context, scope: 'read delete' }), (e) => e.code === 'PERMISSION_DENIED');
    const ready = await preview();
    assert.equal(ready.removed_block_count, 2);
    const result = await apply(ready.preview_id);
    assert.equal(result.new_block_count, 1);
    assert.deepEqual(f.children.get('root').toArray(), result.block_ids);
    assert.equal(f.blocks.get(result.block_ids[0]).get('ty'), 'heading');
    await assert.rejects(apply(ready.preview_id), (e) => e.code === 'VERSION_CONFLICT');
    f.blocks.get(result.block_ids[0]).set('ty', 'file');
    await assert.rejects(preview(), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  } finally { f.doc.destroy(); }
});

test('creates and edits native equation blocks without a text placeholder', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  try {
    const created = await executeExtended('append_blocks', { page_id: pageId,
      blocks: [{ type: 'math_equation', formula: 'a^2+b^2=c^2' }], expected_revision: await revision(),
      idempotency_key: 'equation-create-1' }, context);
    const id = created.block_ids[0], block = f.blocks.get(id);
    assert.equal(block.get('ty'), 'math_equation');
    assert.equal(block.has('external_id'), false);
    await executeExtended('set_block_equation', { page_id: pageId, block_id: id, formula: 'E=mc^2',
      expected_revision: await revision(), idempotency_key: 'equation-edit-1' }, context);
    assert.deepEqual(JSON.parse(block.get('data')), { formula: 'E=mc^2' });
    const copy = await executeExtended('duplicate_block', { page_id: pageId, block_id: id,
      expected_revision: await revision(), idempotency_key: 'equation-copy-1' }, context);
    assert.deepEqual(JSON.parse(f.blocks.get(copy.block_id).get('data')), { formula: 'E=mc^2' });
    await assert.rejects(executeExtended('append_blocks', { page_id: pageId,
      blocks: [{ type: 'math_equation', formula: ' ' }], expected_revision: await revision(),
      idempotency_key: 'equation-invalid-1' }, context), (e) => e.code === 'VALIDATION_ERROR');
    const stale = await revision();
    await assert.rejects(executeExtended('set_block_equation', { page_id: pageId, block_id: id, formula: 'x',
      expected_revision: '0'.repeat(64), idempotency_key: 'equation-stale-1' }, context), (e) => e.code === 'VERSION_CONFLICT');
    assert.equal(await revision(), stale);
  } finally { f.doc.destroy(); }
});

test('copies and deletes explicitly selected plain subtrees and rejects cycles or rich content', async () => {
  const f = fixture(), stored = {};
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, pageId, userId: 'owner', store: { update: async (fn) => fn(stored) } };
  const revision = async () => {
    const state = await readNativeDocument(context);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  const insert = async (blocks, extra = {}) => executeExtended('insert_blocks', {
    page_id: pageId, blocks, ...extra, expected_revision: await revision(), idempotency_key: 'tree-insert-1',
  }, context);
  try {
    const [root, destination] = (await insert([{ type: 'toggle_list', text: 'ریشه' }, { type: 'callout', text: 'مقصد' }])).block_ids;
    const [nested] = (await insert([{ type: 'toggle_list', text: 'فرزند' }], { parent_block_id: root })).block_ids;
    const [leaf] = (await insert([{ type: 'paragraph', text: 'متن' }], { parent_block_id: nested })).block_ids;
    const move = async (parent_block_id) => executeExtended('move_block', { page_id: pageId, block_id: root,
      parent_block_id, include_children: true, expected_revision: await revision(), idempotency_key: 'tree-move-1' }, context);
    await assert.rejects(move(nested), (error) => error.code === 'VALIDATION_ERROR');
    const copy = await executeExtended('duplicate_block', { page_id: pageId, block_id: root, include_children: true,
      expected_revision: await revision(), idempotency_key: 'tree-copy-1' }, context);
    const copyNested = f.children.get(copy.block_id).get(0);
    const copyLeaf = f.children.get(copyNested).get(0);
    assert.notEqual(copyNested, nested); assert.notEqual(copyLeaf, leaf);
    assert.equal(f.texts.get(copyLeaf).toString(), 'متن');
    await move(destination);
    assert.deepEqual(f.children.get(destination).toArray(), [root]);
    f.texts.get(copyLeaf).format(0, 1, { bold: true });
    await assert.rejects(executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId,
      block_id: copy.block_id, include_children: true }, context), (error) => error.code === 'UNSUPPORTED_CAPABILITY');
    f.texts.get(copyLeaf).format(0, 1, { bold: null });
    const preview = await executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId,
      block_id: copy.block_id, include_children: true }, context);
    assert.equal(preview.block.descendant_count, 2);
    await executeExtended('delete_block', { preview_id: preview.preview_id, confirm: true, idempotency_key: 'tree-delete-1' }, context);
    for (const id of [copy.block_id, copyNested, copyLeaf]) assert.equal(f.blocks.has(id), false);
    assert.equal(f.blocks.has(leaf), true);
  } finally { f.doc.destroy(); }
});

test('round-trips simple Persian Markdown and rejects unsupported formatting', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, pageId };
  const source = '# عنوان\n\nمتن فارسی \\* ساده\n\n- [x] انجام شد\n\n> نقل قول\n\n```\nconst x = 1;\n```\n\n---';
  try {
    const blocks = parseSimpleMarkdown(source);
    appendNativeBlocks({ ...f, rootId: 'root', rootChildren: f.children.get('root') }, blocks);
    const state = await readNativeDocument(ctx);
    try { assert.deepEqual(parseSimpleMarkdown(exportSimpleMarkdown(state)), blocks); }
    finally { state.doc.destroy(); }
    assert.throws(() => parseSimpleMarkdown('متن **پررنگ**'), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
    assert.throws(() => parseSimpleMarkdown('```\nکد'), (e) => e.code === 'VALIDATION_ERROR');
    const first = f.blocks.get(f.children.get('root').get(0));
    f.texts.get(first.get('external_id')).format(0, 1, { bold: true });
    const formatted = await readNativeDocument(ctx);
    try { assert.throws(() => exportSimpleMarkdown(formatted), (e) => e.code === 'UNSUPPORTED_CAPABILITY'); }
    finally { formatted.doc.destroy(); }
  } finally { f.doc.destroy(); }
});

test('reads historical document blocks in order and rejects corrupt snapshots', () => {
  const f = fixture();
  try {
    appendNativeBlocks({ ...f, rootId: 'root', rootChildren: f.children.get('root') }, [
      { type: 'heading', text: 'عنوان', level: 2 }, { type: 'paragraph', text: 'متن' },
    ]);
    const snapshot = Y.encodeStateAsUpdate(f.doc);
    const result = readDocumentVersion(snapshot);
    assert.deepEqual(result.blocks.map((b) => b.text), ['عنوان', 'متن']);
    assert.equal(result.blocks[0].data.level, 2); assert.equal(result.truncated, false);
    assert.throws(() => readDocumentVersion(Uint8Array.from([255])), (e) => e.code === 'VERSION_CONFLICT');
  } finally { f.doc.destroy(); }
});

test('reads and replaces supported rich text without discarding editor metadata', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const ctx = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(ctx);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  try {
    const result = await executeExtended('append_blocks', { page_id: pageId,
      blocks: [{ type: 'paragraph', text: 'متن' }], expected_revision: await revision(), idempotency_key: 'rich-append-001' }, ctx);
    const blockId = result.block_ids[0];
    const runs = [
      { text: 'عنوان ', attributes: { bold: true, italic: true } },
      { text: 'پیوند', attributes: { href: 'https://example.com', underline: true } },
      { text: ' پایان' },
    ];
    const args = { page_id: pageId, block_id: blockId, runs, expected_revision: await revision(), idempotency_key: 'rich-set-001' };
    await executeExtended('set_block_rich_text', args, ctx);
    const read = await executeExtended('get_block_rich_text', { page_id: pageId, block_id: blockId }, ctx);
    assert.deepEqual(read.runs, runs);
    await assert.rejects(executeExtended('set_block_rich_text', args, ctx), (e) => e.code === 'VERSION_CONFLICT');
    await assert.rejects(executeExtended('set_block_rich_text', { ...args, expected_revision: read.revision,
      runs: [{ text: 'خطر', attributes: { href: 'javascript:alert(1)' } }] }, ctx), (e) => e.code === 'VALIDATION_ERROR');
    f.texts.get(blockId).format(0, 1, { 'comment-ids': ['comment'] });
    await assert.rejects(executeExtended('set_block_rich_text', { ...args, expected_revision: await revision() }, ctx),
      (e) => e.code === 'UNSUPPORTED_CAPABILITY');
    assert.equal(f.writes(), 2);
  } finally { f.doc.destroy(); }
});

test('appends editor-compatible blocks with revision and permission checks', async () => {
  const f = fixture();
  const ctx = { cloud: f.cloud, token: 'test', workspaceId, pageId };
  const initial = await readNativeDocument(ctx);
  const revision = initial.revision;
  initial.doc.destroy();
  const result = await appendDocumentBlocks(ctx, [
    { type: 'heading', text: 'عنوان', level: 2 }, { type: 'todo_list', text: 'کار', checked: true }, { type: 'divider' },
  ], revision);
  assert.deepEqual(f.children.get('root').toArray(), result.block_ids);
  const [heading, todo, divider] = result.block_ids;
  assert.equal(f.blocks.get(heading).get('data'), '{"level":2}');
  assert.equal(f.texts.get(heading).toString(), 'عنوان');
  assert.equal(f.blocks.get(todo).get('data'), '{"checked":true}');
  assert.equal(f.blocks.get(divider).has('external_id'), false);
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'paragraph', text: 'قدیمی' }], revision), (e) => e.code === 'VERSION_CONFLICT');
  const current = await readNativeDocument(ctx);
  const newRevision = current.revision;
  current.doc.destroy();
  await updateDocumentBlock(ctx, heading, 'عنوان تازه', newRevision);
  assert.equal(f.texts.get(heading).toString(), 'عنوان تازه');
  const updated = await readNativeDocument(ctx);
  const updatedRevision = updated.revision;
  updated.doc.destroy();
  f.texts.get(heading).format(0, 1, { bold: true });
  const formatted = await readNativeDocument(ctx);
  const formattedRevision = formatted.revision;
  formatted.doc.destroy();
  await assert.rejects(updateDocumentBlock(ctx, heading, 'حذف قالب', formattedRevision), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
  assert.notEqual(updatedRevision, newRevision);
  const latest = await readNativeDocument(ctx);
  const latestRevision = latest.revision;
  latest.doc.destroy();
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'heading', text: 'نامعتبر', checked: true }], latestRevision), (e) => e.code === 'VALIDATION_ERROR');
  f.deny();
  await assert.rejects(appendDocumentBlocks(ctx, [{ type: 'paragraph', text: 'ممنوع' }], newRevision), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 2);
  f.doc.destroy();
});

test('inserts, reorders, copies and removes simple root blocks without changing other blocks', async () => {
  const f = fixture(), ctx = { cloud: f.cloud, token: 'test', workspaceId, pageId };
  const revision = async () => { const s = await readNativeDocument(ctx); try { return s.revision; } finally { s.doc.destroy(); } };
  try {
    const { block_ids: [a, b] } = await mutateDocumentBlocks(ctx, await revision(), 'insert', [
      { type: 'heading', text: 'عنوان', level: 2 }, { type: 'paragraph', text: 'متن' },
    ]);
    const { block_ids: [c] } = await mutateDocumentBlocks(ctx, await revision(), 'insert', [{ type: 'todo_list', text: 'کار', checked: true }], a);
    assert.deepEqual(f.children.get('root').toArray(), [a, c, b]);
    await mutateDocumentBlocks(ctx, await revision(), 'move', b, null);
    assert.deepEqual(f.children.get('root').toArray(), [b, a, c]);
    const { block_id: copy } = await mutateDocumentBlocks(ctx, await revision(), 'duplicate', c);
    assert.deepEqual(f.children.get('root').toArray(), [b, a, c, copy]);
    assert.equal(f.texts.get(copy).toString(), 'کار');
    assert.equal(f.blocks.get(copy).get('data'), '{"checked":true}');
    await mutateDocumentBlocks(ctx, await revision(), 'delete', c);
    assert.deepEqual(f.children.get('root').toArray(), [b, a, copy]);
    assert.equal(f.blocks.has(c), false);
    assert.equal(f.texts.has(c), false);
    const state = await readNativeDocument(ctx);
    try { assert.equal(describeNativeBlock(state, copy).text, 'کار'); } finally { state.doc.destroy(); }
    const rev = await revision(), writes = f.writes();
    await assert.rejects(mutateDocumentBlocks(ctx, rev, 'move', a, a), (e) => e.code === 'VALIDATION_ERROR');
    f.texts.get(copy).format(0, 1, { bold: true });
    await assert.rejects(mutateDocumentBlocks(ctx, await revision(), 'delete', copy), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
    assert.equal(f.writes(), writes);
  } finally { f.doc.destroy(); }
});

test('block deletion preview is user-bound, revision checked and single-use', async () => {
  const f = fixture(), state = { previews: {} };
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, userId: 'user-a', store: { update: async (fn) => fn(state) } };
  try {
    const [id] = appendNativeBlocks({ ...f, rootId: 'root', rootChildren: f.children.get('root') }, [{ type: 'paragraph', text: 'متن' }]);
    const preview = await executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId, block_id: id }, context);
    const args = { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-block-1' };
    await assert.rejects(executeExtended('delete_block', args, { ...context, userId: 'user-b' }), (e) => e.code === 'VERSION_CONFLICT');
    await assert.rejects(executeExtended('delete_block', { ...args, confirm: false }, context), (e) => e.code === 'VALIDATION_ERROR');
    assert.equal((await executeExtended('delete_block', args, context)).deleted, true);
    await assert.rejects(executeExtended('delete_block', args, context), (e) => e.code === 'VERSION_CONFLICT');
    assert.equal(f.writes(), 1);
  } finally { f.doc.destroy(); }
});

test('attaches and renames a local file block without exposing or changing the stored file', async () => {
  const f = fixture();
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    if (path.endsWith('/file-123') && options.binary) return Buffer.from('file');
    return f.cloud(path, token, options);
  };
  const context = { cloud, token: 'test', workspaceId, userId: 'user', origin: 'https://app.example' };
  try {
    const list = await executeExtended('list_attachments', { page_id: pageId }, context);
    const args = { page_id: pageId, file_id: 'file-123', name: 'سند', expected_revision: list.revision, idempotency_key: 'attach-file-1' };
    const result = await executeExtended('attach_file_to_page', args, context);
    const attached = await executeExtended('list_attachments', { page_id: pageId }, context);
    assert.deepEqual(attached.attachments, [{ block_id: result.block_id, file_id: 'file-123', name: 'سند' }]);
    await assert.rejects(executeExtended('attach_file_to_page', { ...args, expected_revision: attached.revision }, context), (e) => e.code === 'VALIDATION_ERROR');
    await executeExtended('rename_attachment', { page_id: pageId, block_id: result.block_id, name: 'نام تازه',
      expected_revision: attached.revision, idempotency_key: 'rename-file-1' }, context);
    assert.equal((await executeExtended('list_attachments', { page_id: pageId }, context)).attachments[0].name, 'نام تازه');
    assert.equal(f.writes(), 2);
  } finally { f.doc.destroy(); }
});

test('requires detaching a file and a current preview before deleting stored bytes', async () => {
  const f = fixture(), state = { previews: {} };
  let bytes = Buffer.from('file'), deletes = 0;
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    if (path.endsWith('/file-123')) {
      if (options.method === 'DELETE') { deletes++; return null; }
      if (options.binary) return bytes;
    }
    return f.cloud(path, token, options);
  };
  const ctx = { cloud, token: 'test', workspaceId, userId: 'user', origin: 'https://app.example', store: { update: async (fn) => fn(state) } };
  try {
    const list = await executeExtended('list_attachments', { page_id: pageId }, ctx);
    const block = await executeExtended('attach_file_to_page', { page_id: pageId, file_id: 'file-123', name: 'فایل',
      expected_revision: list.revision, idempotency_key: 'attach-file-2' }, ctx);
    const previewArgs = { operation: 'delete_attachment', page_id: pageId, file_id: 'file-123' };
    await assert.rejects(executeExtended('preview_changes', previewArgs, ctx), (e) => e.code === 'VALIDATION_ERROR');
    const detach = await executeExtended('preview_changes', { operation: 'delete_block', page_id: pageId, block_id: block.block_id }, ctx);
    await executeExtended('delete_block', { preview_id: detach.preview_id, confirm: true, idempotency_key: 'detach-file-1' }, ctx);
    const old = await executeExtended('preview_changes', previewArgs, ctx);
    bytes = Buffer.from('changed');
    await assert.rejects(executeExtended('delete_attachment', { preview_id: old.preview_id, confirm: true, idempotency_key: 'delete-file-1' }, ctx), (e) => e.code === 'VERSION_CONFLICT');
    const preview = await executeExtended('preview_changes', previewArgs, ctx);
    await executeExtended('delete_attachment', { preview_id: preview.preview_id, confirm: true, idempotency_key: 'delete-file-2' }, ctx);
    assert.equal(deletes, 1);
  } finally { f.doc.destroy(); }
});

test('finds explicit nested page mentions and subpages without matching person mentions', async () => {
  const f = fixture();
  const target = '12345678-1234-4234-8234-123456789bbb';
  const context = { cloud: f.cloud, token: 'test', workspaceId, pageId };
  const state = await readNativeDocument(context);
  try {
    const [parent] = appendNativeBlocks(state, [{ type: 'toggle_list', text: 'بخش' }]);
    const [child, person] = appendNativeBlocks(state, [
      { type: 'paragraph', text: '' }, { type: 'paragraph', text: '' },
    ], parent);
    state.texts.get(child).insert(0, '$', { mention: { type: 'page', page_id: target } });
    state.texts.get(person).insert(0, '$', { mention: { type: 'person', page_id: target, person_id: 'p' } });
    const sub = new Y.Map();
    for (const [k, v] of Object.entries({ id: 'sub', ty: 'sub_page', parent: state.rootId, children: 'sub', data: JSON.stringify({ view_id: target }) })) sub.set(k, v);
    state.blocks.set('sub', sub); state.children.set('sub', new Y.Array()); state.rootChildren.push(['sub']);
    assert.deepEqual(findNativePageReferences(state, target), {
      references: [{ block_id: child, type: 'paragraph' }, { block_id: 'sub', type: 'sub_page' }], truncated: false,
    });
  } finally { state.doc.destroy(); f.doc.destroy(); }
});

test('searches local document attachments with scoped pagination and read permissions', async () => {
  const f = fixture();
  const denied = '12345678-1234-4234-8234-123456789bbb';
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: '12345678-1234-4234-8234-123456789000', children: [
      { view_id: pageId, layout: 0 }, { view_id: denied, layout: 0 }, { view_id: pageId, layout: 0 },
    ] };
    if (path.includes('/collab/' + denied + '/permission')) return { object_id: denied, collab_type: 0, can_read: false };
    return f.cloud(path, token, options);
  };
  const ctx = { cloud, token: 'test', workspaceId, userId: 'user', origin: 'https://app.hambaft.ir' };
  try {
    const state = await readNativeDocument({ ...ctx, pageId });
    const revision = state.revision; state.doc.destroy();
    const url = 'https://app.hambaft.ir/api/file_storage/' + workspaceId + '/v1/blob/' + pageId + '/file123';
    await mutateDocumentBlocks({ ...ctx, pageId }, revision, 'attach_file', url, 'كالا.pdf');
    const first = await executeExtended('search_attachments', { query: 'کالا', scan_limit: 1 }, ctx);
    assert.equal(first.matches.length, 1);
    assert.equal(first.matches[0].file_id, 'file123');
    assert.equal(first.has_more, true);
    await assert.rejects(executeExtended('search_attachments', { query: 'دیگر', cursor: first.next_cursor }, ctx), e => e.code === 'VERSION_CONFLICT');
    const second = await executeExtended('search_attachments', { query: 'کالا', cursor: first.next_cursor }, ctx);
    assert.equal(second.matches.length, 0);
    assert.equal(second.has_more, false);
    await assert.rejects(executeExtended('search_attachments', { query: 'کالا', page_ids: [pageId, pageId] }, ctx), e => e.code === 'VALIDATION_ERROR');
  } finally { f.doc.destroy(); }
});

test('updates native checklist and heading properties without replacing other metadata', async () => {
  const f = fixture();
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.includes('/folder?')) return { view_id: pageId, access_level: 50 };
    return f.cloud(path, token, options);
  };
  const ctx = { cloud, token: 'test', workspaceId, pageId };
  const revision = async () => {
    const state = await readNativeDocument(ctx);
    try { return state.revision; } finally { state.doc.destroy(); }
  };
  try {
    const created = await appendDocumentBlocks(ctx, [{ type: 'todo_list', text: 'کار' }, { type: 'heading', level: 1, text: 'عنوان' }], await revision());
    const [todo, heading] = created.block_ids;
    const args = { page_id: pageId, block_id: todo, checked: true, expected_revision: await revision(), idempotency_key: 'update-block-001' };
    await assert.rejects(executeExtended('update_block', { ...args, level: 2 }, ctx), e => e.code === 'INVALID_FIELD_TYPE');
    await assert.rejects(executeExtended('update_block', { ...args, expected_revision: '0'.repeat(64) }, ctx), e => e.code === 'VERSION_CONFLICT');
    await executeExtended('update_block', { ...args, text: 'انجام شد' }, ctx);
    await executeExtended('update_block', { page_id: pageId, block_id: heading, level: 2, expected_revision: await revision(), idempotency_key: 'update-block-002' }, ctx);
    const state = await readNativeDocument(ctx);
    try {
      assert.equal(describeNativeBlock(state, todo).data.checked, true);
      assert.equal(describeNativeBlock(state, todo).text, 'انجام شد');
      assert.equal(describeNativeBlock(state, heading).data.level, 2);
    } finally { state.doc.destroy(); }
    assert.equal(f.writes(), 3);
  } finally { f.doc.destroy(); }
});

test('reads a new document from native state when Cloud JSON conversion fails', async (t) => {
  const f = fixture(); t.after(() => f.doc.destroy());
  const cloud = async (path, token, options) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: workspaceId, role: 'Owner' }];
    if (path.endsWith('/page-view/' + pageId)) return { view: { view_id: pageId, layout: 0 } };
    if (path.includes('/json?')) throw Object.assign(Error('conversion failed'), { code: 'UPSTREAM_ERROR' });
    return f.cloud(path, token, options);
  };
  const result = await executeExtended('get_document', { page_id: pageId, include_revision: true },
    { cloud, token: 'test', workspaceId, userId: 'owner' });
  assert.equal(result.document.source, 'native_collab');
  assert.equal(result.document.collab.document.page_id, 'root');
  assert.match(result.revision, /^[a-f0-9]{64}$/);
});
