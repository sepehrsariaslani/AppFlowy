import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import { appendNativeBlocks } from './native-document.js';
import { describeRowDocument } from './row-document.js';
import { decodeRowTemplateSnapshot, encodeRowTemplateSnapshot, insertRowTemplateSnapshot,
  readRowTemplates, writeRowTemplates } from './row-templates.js';
import { richFieldTextBlocks } from './row-field-conversion.js';

function documentState(rootId) {
  const doc = new Y.Doc(), document = new Y.Map(), blocks = new Y.Map(), meta = new Y.Map();
  const children = new Y.Map(), texts = new Y.Map(), rootChildren = new Y.Array(), root = new Y.Map();
  doc.getMap('data').set('document', document);
  document.set('page_id', rootId); document.set('blocks', blocks); document.set('meta', meta);
  meta.set('children_map', children); meta.set('text_map', texts);
  blocks.set(rootId, root); root.set('id', rootId); root.set('ty', 'page'); root.set('children', rootId);
  children.set(rootId, rootChildren);
  return { doc, blocks, children, texts, rootId, rootChildren };
}

test('native protobuf templates retain nested tables and rich text with fresh block identities', () => {
  const source = documentState('source'), target = documentState('target');
  try {
    appendNativeBlocks(source, [{ type: 'heading', level: 2, text: 'عنوان' },
      { type: 'paragraph', text: 'فارسی', runs: [{ text: 'فارسی', attributes: { bold: true, underline: true } }] },
      { type: 'table', rows: [['الف', 'ب'], ['ج', 'د']], header_row: true }]);
    const snapshot = decodeRowTemplateSnapshot(encodeRowTemplateSnapshot(source));
    const ids = insertRowTemplateSnapshot(target, snapshot);
    assert.ok(ids.length > 3); assert.ok(ids.every((id) => !source.blocks.has(id)));
    const result = describeRowDocument(target);
    assert.match(result.markdown, /عنوان/); assert.match(result.markdown, /\| الف \| ب \|/);
    const paragraph = result.blocks.find((block) => block.text === 'فارسی');
    assert.deepEqual(paragraph.rich_text[0].attributes, { bold: true, underline: true });
    assert.ok(result.blocks.some((block) => block.type === 'simple_table_cell'));
    snapshot.blocks[snapshot.page_id].ty = 'invalid';
    assert.throws(() => insertRowTemplateSnapshot(target, snapshot), (error) => error.code === 'UNSUPPORTED_CAPABILITY');
  } finally { source.doc.destroy(); target.doc.destroy(); }
});

test('template projections merge per-record entries and preserve legacy deletes', () => {
  const doc = new Y.Doc(), metas = doc.getMap('metas');
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  try {
    writeRowTemplates(metas, [{ template_id: 'a', name: 'یک' }, { template_id: 'b', name: 'دو' }]);
    metas.set('row_template_v2:a', JSON.stringify({ template_id: 'a', name: 'ویرایش' }));
    assert.equal(readRowTemplates(metas)[0].name, 'ویرایش');
    const legacy = JSON.stringify([{ template_id: 'b', name: 'قدیمی' }]);
    metas.set('row_templates', legacy);
    assert.notEqual(metas.get('row_templates_projection_sha256'), hash(legacy));
    assert.deepEqual(readRowTemplates(metas), [{ template_id: 'b', name: 'قدیمی' }]);
    writeRowTemplates(metas, [{ template_id: 'b', name: 'تازه' }]);
    assert.equal(metas.get('row_template_v2:a'), 'null');
    assert.deepEqual(readRowTemplates(metas), [{ template_id: 'b', name: 'تازه' }]);
  } finally { doc.destroy(); }
});

test('rich field conversion preserves marks across Persian list boundaries', () => {
  const text = 'عنوان\n\n- مورد';
  const raw = JSON.stringify({ v: 1, min_v: 1, text, delta: [
    { insert: 'عنوان', attributes: { bold: true } }, { insert: '\n\n- مورد', attributes: { italic: true } },
  ] });
  assert.deepEqual(richFieldTextBlocks(raw, text), [
    { type: 'paragraph', text: 'عنوان', runs: [{ text: 'عنوان', attributes: { bold: true } }] },
    { type: 'bulleted_list', text: 'مورد', runs: [{ text: 'مورد', attributes: { italic: true } }] },
  ]);
  assert.throws(() => richFieldTextBlocks(raw, 'متن تغییرکرده'), (error) => error.code === 'UNSUPPORTED_CAPABILITY');
});
