import { fromBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

import { getBlock, getBlocks, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey, type YSharedRoot } from '@/application/types';

import { decodeTemplateDocumentSnapshot } from './document';
import { encodePortableMarkdown, getPortableHttpUrl } from './portable-markdown';
import { MAX_PORTABLE_TEMPLATE_BYTES, PortableTemplateError } from './portable-package';

const delimiters = { bold: '**', italic: '*', strikethrough: '~~' } as const;
type Mark = keyof typeof delimiters | 'code' | 'link';
type TextRun = { text: string; mark: Mark | null; href?: string };
type PortableBlock = {
  type: BlockType.Paragraph | BlockType.HeadingBlock | BlockType.BulletedListBlock |
    BlockType.NumberedListBlock | BlockType.TodoListBlock | BlockType.CodeBlock | BlockType.DividerBlock;
  level?: number;
  number?: number;
  checked?: boolean;
  language?: string;
  runs: TextRun[];
  children: PortableBlock[];
};
const roundTripDocumentId = '00000000-0000-4000-8000-000000000001';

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

function exportableHref(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false;
  const parsed = getPortableHttpUrl(value);

  if (!parsed) return false;
  // Don't include common auth parameters or signed-download credentials
  // in a portable file. Unknown query names aren't proof of authorization.
  const credentialKey = /^(?:password|passwd|token|access[_-]?token|auth[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|signature|sig|x-amz-.+|x-goog-signature)$/i;
  let hasCredential = false;

  parsed.searchParams.forEach((_value, key) => {
    if (credentialKey.test(key)) hasCredential = true;
  });
  // Query-like fragments are also used by sign-in flows.
  const fragment = new URLSearchParams(parsed.hash.slice(1).replace(/^.*?\?/, ''));

  fragment.forEach((_value, key) => {
    if (credentialKey.test(key)) hasCredential = true;
  });
  return !hasCredential;
}

function markdownRun({ text, mark, href }: TextRun) {
  if (!mark) return escapeText(text);
  if (!text.trim() || text.trim() !== text) return reject();
  if (mark === 'link') {
    if (!exportableHref(href)) return reject();
    // Angle destinations keep parentheses literal. Encode '&' so an
    // entity-looking substring in the URL cannot be decoded by Markdown.
    return '[' + escapeText(text) + '](<' + href.replace(/&/g, '&amp;') + '>)';
  }
  if (mark !== 'code') return delimiters[mark] + escapeText(text) + delimiters[mark];

  const size = (text.match(/`+/g) ?? []).reduce((n, run) => Math.max(n, run.length), 0) + 1;
  const fence = '`'.repeat(size);

  return text.includes('`') ? fence + ' ' + text + ' ' + fence : fence + text + fence;
}

/** Read raw text/metadata instead of silently omitting unknown attributes. */
function readPortableBlocks(doc: Y.Doc): PortableBlock[] {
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
  const total = getBlocks(root).size;

  if (!ids || total > 2501) return reject();
  const seen = new Set([pageId]);
  let textUnits = 0;
  const readBlock = (id: string, parentId: string, depth: number): PortableBlock => {
    if (depth > 8 || seen.has(id)) return reject();
    seen.add(id);
    const block = getBlock(id, root);
    const type = block?.get(YjsEditorKey.block_type);

    if (!block || (type !== BlockType.Paragraph && type !== BlockType.HeadingBlock &&
      type !== BlockType.BulletedListBlock && type !== BlockType.NumberedListBlock && type !== BlockType.TodoListBlock &&
      type !== BlockType.CodeBlock && type !== BlockType.DividerBlock) ||
      block.get(YjsEditorKey.block_parent) !== parentId) return reject();
    const isList = type === BlockType.BulletedListBlock || type === BlockType.NumberedListBlock || type === BlockType.TodoListBlock;

    if (depth && !isList) return reject();
    const children = getChildrenArray(block.get(YjsEditorKey.block_children), root)?.toArray();

    if (!children || (!isList && children.length)) return reject();
    const data = simpleData(block.get(YjsEditorKey.block_data));
    const { level, number, checked, language } = data;
    const keyCount = Object.keys(data).length;

    if (type === BlockType.HeadingBlock) {
      if (keyCount !== 1 || typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6) return reject();
    } else if (type === BlockType.NumberedListBlock) {
      if (keyCount !== 1 || typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 999999999) return reject();
    } else if (type === BlockType.TodoListBlock) {
      if (keyCount !== 1 || typeof checked !== 'boolean') return reject();
    } else if (type === BlockType.CodeBlock) {
      if (keyCount !== 1 || typeof language !== 'string' || !/^[a-zA-Z0-9_+#.-]{1,50}$/.test(language)) return reject();
    } else if (keyCount) {
      return reject();
    }

    const externalId = block.get(YjsEditorKey.block_external_id);
    const externalType = block.get(YjsEditorKey.block_external_type);

    if (type === BlockType.DividerBlock && !externalId && !externalType) {
      return { type, runs: [], children: [] };
    }
    if (externalType !== YjsEditorKey.text) return reject();
    const yText = getText(externalId, root);

    if (!(yText instanceof Y.Text) || (textUnits += yText.length) > MAX_PORTABLE_TEMPLATE_BYTES) return reject();
    const runs: TextRun[] = [];
    const forbidden = type === BlockType.CodeBlock ? /[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/ : /[\u0000-\u001f\u007f\u2028\u2029]/;

    for (const { insert, attributes } of yText.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
      if (typeof insert !== 'string' || !insert || forbidden.test(insert)) return reject();
      const marks = Object.keys(attributes ?? {});
      const key = marks[0];

      if (type === BlockType.DividerBlock || (type === BlockType.CodeBlock && marks.length)) return reject();
      if (marks.length > 1) return reject();
      const attribute = key ? attributes?.[key] : undefined;
      let mark: Mark | null = null;
      let href: string | undefined;

      if (key === 'href') {
        if (!exportableHref(attribute)) return reject();
        mark = 'link';
        href = attribute;
      } else if (key) {
        if (attribute !== true || !(key === 'code' || Object.prototype.hasOwnProperty.call(delimiters, key))) return reject();
        mark = key as Mark;
      }
      const last = runs[runs.length - 1];

      if (last?.mark === mark && last.href === href) last.text += insert;
      else runs.push({ text: insert, mark, ...(href === undefined ? {} : { href }) });
    }

    return {
      type, runs, children: children.map((child) => readBlock(child, id, depth + 1)),
      ...(typeof level === 'number' ? { level } : {}),
      ...(typeof number === 'number' ? { number } : {}),
      ...(typeof checked === 'boolean' ? { checked } : {}),
      ...(typeof language === 'string' ? { language } : {}),
    };
  };
  const blocks = ids.map((id) => readBlock(id, pageId, 0));

  if (seen.size !== total) return reject();
  return blocks;
}

function markdownBlock({ type, level, number, checked, language, runs, children }: PortableBlock, indent = ''): string {
  if (type === BlockType.DividerBlock) return '---';
  if (type === BlockType.CodeBlock) {
    const code = runs.map(({ text }) => text).join('');
    const longest = (code.match(/~+/g) ?? []).reduce((n, run) => Math.max(n, run.length), 2);
    const fence = '~'.repeat(longest + 1);

    return [fence + language, code, fence].join('\n');
  }
  if (!runs.length || runs[0].text.trimStart() !== runs[0].text ||
    runs[runs.length - 1].text.trimEnd() !== runs[runs.length - 1].text) return reject();
  const prefix = type === BlockType.TodoListBlock ? '- [' + (checked ? 'x' : ' ') + '] ' :
    type === BlockType.BulletedListBlock ? '- ' :
    number !== undefined ? number + '. ' : level !== undefined ? '#'.repeat(level) + ' ' : '';
  // A task marker belongs to the item's text, not to its indentation width.
  const childIndent = indent + ' '.repeat(type === BlockType.TodoListBlock ? 2 : prefix.length);

  return [indent + prefix + runs.map(markdownRun).join(''),
    ...children.map((child) => markdownBlock(child, childIndent))].join('\n');
}

/** The production importer must reconstruct the original Yjs block tree,
 * list state and exact supported marks before a download is allowed. */
export function exportPortableMarkdown(doc: Y.Doc): string {
  const reconstructed = new Y.Doc();

  try {
    const blocks = readPortableBlocks(doc);

    if (!blocks.length || (blocks.length === 1 && blocks[0].type === BlockType.Paragraph && !blocks[0].runs.length)) return '';
    const markdown = blocks.map((block) => markdownBlock(block)).join('\n\n');

    if (new Blob([markdown]).size > MAX_PORTABLE_TEMPLATE_BYTES) return reject();
    const snapshot = decodeTemplateDocumentSnapshot(encodePortableMarkdown(markdown, roundTripDocumentId));

    if (!snapshot || snapshot.isDocumentEmpty) return reject();
    Y.applyUpdate(reconstructed, fromBase64(snapshot.encodedState));
    if (JSON.stringify(readPortableBlocks(reconstructed)) !== JSON.stringify(blocks)) return reject();
    return markdown;
  } catch {
    return reject();
  } finally {
    reconstructed.destroy();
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
