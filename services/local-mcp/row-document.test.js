import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { appendNativeBlocks, inspectDocumentReplacement, replaceNativeDocument } from './native-document.js';
import { describeRowDocument, rowCreationRequestId, rowDocumentId } from './row-document.js';
import { parseRowMarkdown, prepareRowBlocks } from './row-blocks.js';
import { fieldTextBlocks } from './row-field-conversion.js';

function documentState() {
  const doc = new Y.Doc(), document = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
  const children = new Y.Map(), texts = new Y.Map(), rootChildren = new Y.Array(), root = new Y.Map();
  doc.getMap('data').set('document', document);
  document.set('page_id', 'root'); document.set('blocks', blocks); document.set('meta', meta);
  meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set('root', root); root.set('id', 'root'); root.set('ty', 'page'); root.set('children', 'root');
  children.set('root', rootChildren);
  return { doc, blocks, children, texts, rootId: 'root', rootChildren };
}

test('row document IDs follow the editor UUIDv5 convention and request IDs are stable', () => {
  assert.equal(rowDocumentId('12345678-1234-4234-8234-123456789bbb'), '4401211e-06e7-5e20-ac90-149941f5c40c');
  assert.equal(rowCreationRequestId('workspace', 'key'), rowCreationRequestId('workspace', 'key'));
  assert.notEqual(rowCreationRequestId('workspace', 'key'), rowCreationRequestId('other', 'key'));
});

test('parses Persian fields and Markdown structures without changing fenced code', () => {
  assert.deepEqual(fieldTextBlocks('خط اول\r\nخط دوم\n\n- مورد\n1. شماره\n- [x] انجام شد'), [
    { type: 'paragraph', text: 'خط اول\nخط دوم' }, { type: 'bulleted_list', text: 'مورد' },
    { type: 'numbered_list', text: 'شماره' }, { type: 'todo_list', text: 'انجام شد', checked: true },
  ]);
  const blocks = parseRowMarkdown('# عنوان\n\n| نام | مقدار |\n| --- | --- |\n| الف | ب |\n\n![عکس](https://example.com/a.png)\n\n$$\nx+y\n$$\n\n```\n| --- |\n```');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'table', 'image', 'math_equation', 'code']);
  assert.deepEqual(blocks[1].rows, [['نام', 'مقدار'], ['الف', 'ب']]);
  assert.throws(() => parseRowMarkdown('| نام | مقدار |\n| --- | --- |\n| یک |'), (e) => e.code === 'UNSUPPORTED_CAPABILITY');
});

test('rejects unsafe media and checks access before resolving a database view', async () => {
  let checked = false;
  const deny = async () => { checked = true; throw Error('denied'); };
  await assert.rejects(prepareRowBlocks([{ type: 'image', url: 'javascript:alert(1)' }], {}, 'doc', deny),
    (e) => e.code === 'VALIDATION_ERROR');
  await assert.rejects(prepareRowBlocks([{ type: 'database_view', database_id: 'db', view_id: 'view' }],
    { workspaceId: 'ws' }, 'doc', deny), /denied/);
  assert.equal(checked, true);
});

test('native blocks, table and rich text can be read and safely replaced', async () => {
  const state = documentState();
  try {
    const prepared = await prepareRowBlocks([
      { type: 'paragraph', runs: [{ text: 'متن', attributes: { bold: true } }] },
      { type: 'image', url: 'https://example.com/image.png', caption: 'عکس' },
      { type: 'attachment', url: 'https://example.com/file.pdf', name: 'فایل' },
      { type: 'link', url: 'https://example.com', text: 'پیوند' },
      { type: 'table', rows: [['نام', 'مقدار'], ['الف', 'ب']], header_row: true },
    ], {}, 'doc');
    const ids = appendNativeBlocks(state, prepared);
    const result = describeRowDocument(state);
    assert.equal(result.markdown_complete, true);
    assert.match(result.markdown, /\*\*متن\*\*/);
    assert.match(result.markdown, /\| نام \| مقدار \|/);
    assert.ok(result.blocks.some((b) => b.type === 'simple_table_cell'));
    // A Cloud-created block may use independent text and children keys.
    const block = state.blocks.get(ids[0]), textKey = block.get('external_id'), childKey = block.get('children');
    const copiedText = new Y.Text(); state.texts.set('separate-text', copiedText); copiedText.applyDelta(state.texts.get(textKey).toDelta());
    state.children.set('separate-children', new Y.Array());
    block.set('external_id', 'separate-text'); block.set('children', 'separate-children');
    state.texts.delete(textKey); state.children.delete(childKey);
    const replacement = [{ type: 'paragraph', text: 'جایگزین' }];
    assert.ok(inspectDocumentReplacement(state, replacement).removed_block_count > ids.length);
    replaceNativeDocument(state, replacement);
    assert.equal(describeRowDocument(state).markdown, 'جایگزین');
    assert.equal(state.texts.has('separate-text'), false);
  } finally { state.doc.destroy(); }
});

test('block pagination can read past the Markdown summary limit', () => {
  const state = documentState();
  try {
    for (let i = 0; i < 6; i++) appendNativeBlocks(state, Array.from({ length: 100 }, (_, j) => ({
      type: 'paragraph', text: String(i * 100 + j),
    })));
    assert.equal(describeRowDocument(state).truncated, true);
    const full = describeRowDocument(state, { allBlocks: true });
    assert.equal(full.truncated, false); assert.equal(full.blocks.length, 600);
    assert.equal(full.blocks[599].text, '599');
  } finally { state.doc.destroy(); }
});
