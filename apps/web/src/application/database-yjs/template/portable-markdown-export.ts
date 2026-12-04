import { fromBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

import { getBlock, getBlocks, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey, type YSharedRoot } from '@/application/types';
import { parseMarkdown } from '@/components/editor/parsers/markdown-parser';

import { PortableTemplateError } from './portable-package';

type FlatBlock = { type: BlockType.Paragraph | BlockType.HeadingBlock; level?: number; text: string };

function reject(): never {
  throw new PortableTemplateError('unsupported');
}

function simpleData(raw: unknown): Record<string, unknown> {
  if (raw !== undefined && typeof raw !== 'string') return reject();
  const data: unknown = raw ? JSON.parse(raw) : {};

  if (!data || typeof data !== 'object' || Array.isArray(data)) return reject();
  return data as Record<string, unknown>;
}

// CommonMark permits escaping every ASCII punctuation character. Never pass
// authored text through as Markdown syntax (HTML, links, list markers, etc.).
function escapeText(value: string) {
  return Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    const punctuation = (code >= 33 && code <= 47) || (code >= 58 && code <= 64) ||
      (code >= 91 && code <= 96) || (code >= 123 && code <= 126);

    return punctuation ? '\\' + char : char;
  }).join('');
}

/** Only flat, plain paragraphs and headings. Read raw text/metadata instead of
 * letting the editor converter silently omit unknown blocks or attributes. */
export function exportPortableMarkdown(doc: Y.Doc): string {
  try {
    if (doc.store.pendingDs || doc.store.pendingStructs) return reject();
    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
    const pageId = getPageId(root);
    const page = getBlock(pageId, root);

    if (!page || page.get(YjsEditorKey.block_type) !== BlockType.Page ||
      Object.keys(simpleData(page.get(YjsEditorKey.block_data))).length) return reject();
    const pageTextId = page.get(YjsEditorKey.block_external_id);
    const pageText = pageTextId ? getText(pageTextId, root) : undefined;

    if (pageText && (!(pageText instanceof Y.Text) || pageText.length)) return reject();
    const ids = getChildrenArray(page.get(YjsEditorKey.block_children), root)?.toArray();

    if (!ids || ids.length > 2500 || new Set(ids).size !== ids.length ||
      getBlocks(root).size !== ids.length + 1) return reject();
    const blocks: FlatBlock[] = ids.map((id) => {
      const block = getBlock(id, root);
      const type = block?.get(YjsEditorKey.block_type);

      if (!block || (type !== BlockType.Paragraph && type !== BlockType.HeadingBlock) ||
        block.get(YjsEditorKey.block_parent) !== pageId ||
        block.get(YjsEditorKey.block_external_type) !== YjsEditorKey.text ||
        getChildrenArray(block.get(YjsEditorKey.block_children), root)?.length !== 0) return reject();
      const data = simpleData(block.get(YjsEditorKey.block_data));
      const rawLevel = data.level;

      if ((type === BlockType.Paragraph && Object.keys(data).length) ||
        (type === BlockType.HeadingBlock && (Object.keys(data).length !== 1 ||
          typeof rawLevel !== 'number' || !Number.isInteger(rawLevel) || rawLevel < 1 || rawLevel > 6))) return reject();

      const yText = getText(block.get(YjsEditorKey.block_external_id), root);

      if (!(yText instanceof Y.Text)) return reject();
      const text = yText.toDelta().map(({ insert, attributes }: { insert: unknown; attributes?: object }) => {
        if (typeof insert !== 'string' || (attributes && Object.keys(attributes).length)) return reject();
        return insert;
      }).join('');

      if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(text)) return reject();
      return { type, text, ...(typeof rawLevel === 'number' ? { level: rawLevel } : {}) };
    });

    if (!blocks.length || (blocks.length === 1 && blocks[0].type === BlockType.Paragraph && !blocks[0].text)) return '';
    if (blocks.some(({ text }) => !text || text.trim() !== text)) return reject();
    const markdown = blocks.map(({ text, level }) =>
      (level ? '#'.repeat(level) + ' ' : '') + escapeText(text)).join('\n\n');

    if (new Blob([markdown]).size > 1024 * 1024) return reject();
    const rebuilt = parseMarkdown(markdown);

    // Same parser used for import. Confirm type, level, ordering and exact
    // text; no nested blocks, data or marks may appear during reconstruction.
    if (rebuilt.length !== blocks.length || rebuilt.some((block, i) => {
      const original = blocks[i];
      const data = block.data as { level?: unknown } | undefined;

      return block.type !== original.type || block.text !== original.text ||
        block.children.length > 0 || block.formats.length > 0 ||
        data?.level !== original.level || Object.keys(data ?? {}).length !== (original.level ? 1 : 0);
    })) return reject();
    return markdown;
  } catch {
    return reject();
  }
}

export function exportPortableSnapshot(encodedState: string): string {
  const doc = new Y.Doc();

  try {
    Y.applyUpdate(doc, fromBase64(encodedState));
    return exportPortableMarkdown(doc);
  } finally {
    doc.destroy();
  }
}
