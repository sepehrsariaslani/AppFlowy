import * as Y from 'yjs';
import { BlockType, YjsEditorKey as K } from '@/application/types';

export function makeSnapshot(text: string, extra?: BlockType) {
  const doc = new Y.Doc();
  const root = new Y.Map();
  const blocks = new Y.Map();
  const meta = new Y.Map();
  const children = new Y.Map();
  const texts = new Y.Map();
  doc.getMap(K.data_section).set(K.document, root);
  root.set(K.page_id, 'page');
  root.set(K.blocks, blocks);
  root.set(K.meta, meta);
  meta.set(K.children_map, children);
  meta.set(K.text_map, texts);
  const add = (id: string, type: BlockType, parent: string | null, value: string) => {
    const block = new Y.Map();
    blocks.set(id, block);
    block.set(K.block_type, type);
    block.set(K.block_children, id);
    block.set(K.block_external_id, id);
    if (parent) block.set(K.block_parent, parent);
    const list = new Y.Array<string>();
    children.set(id, list);
    texts.set(id, new Y.Text(value));
    if (parent) (children.get(parent) as Y.Array<string>).push([id]);
  };
  add('page', BlockType.Page, null, '');
  add('text', BlockType.Paragraph, 'page', text);
  if (extra) add('extra', extra, 'page', 'not historical content');
  return doc;
}
