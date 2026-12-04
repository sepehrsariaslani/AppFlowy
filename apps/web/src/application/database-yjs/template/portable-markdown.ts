import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import * as Y from 'yjs';

import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { getPageId, initializeDocumentStructure } from '@/application/slate-yjs/utils/yjs';
import { YjsEditorKey, type YDoc, type YSharedRoot } from '@/application/types';
import { parsedBlockToSlateElement } from '@/components/app/import/markdown-to-blocks';
import { parseMarkdown } from '@/components/editor/parsers/markdown-parser';
import { extractTextFromMDAST } from '@/components/editor/parsers/mdast-utils';

import { encodeTemplateDocumentSnapshot, readTemplateDocumentEmptiness } from './document';
import { PortableTemplateError } from './portable-package';

const MAX_NODES = 2500;
const MAX_DEPTH = 20;
const allowedChildren: Readonly<Record<string, readonly string[]>> = {
  root: ['paragraph', 'heading', 'list', 'code', 'thematicBreak'],
  list: ['listItem'],
  listItem: ['paragraph', 'list', 'code', 'thematicBreak', 'heading'],
  paragraph: ['text', 'strong', 'emphasis', 'delete', 'inlineCode', 'link', 'break'],
  heading: ['text', 'strong', 'emphasis', 'delete', 'inlineCode', 'link', 'break'],
  strong: ['text', 'strong', 'emphasis', 'delete', 'link', 'break'],
  emphasis: ['text', 'strong', 'emphasis', 'delete', 'link', 'break'],
  delete: ['text', 'strong', 'emphasis', 'delete', 'link', 'break'],
  link: ['text', 'strong', 'emphasis', 'delete', 'inlineCode', 'break'],
  text: [],
  inlineCode: [],
  break: [],
  code: [],
  thematicBreak: [],
};
type MarkdownNode = {
  type: string;
  children?: MarkdownNode[];
  meta?: string;
  url?: string;
  title?: string;
};

export function getPortableHttpUrl(value: string | undefined): URL | undefined {
  if (!value || !/^https?:\/\/[^/?#]/i.test(value) || /[\s\\<>\u0000-\u001f\u007f]/u.test(value)) return undefined;
  try {
    const url = new URL(value);

    if (!url.hostname || url.username || url.password) return undefined;
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** The shared paste parser may deliberately drop unknown nodes. Here reject
 * the entire package instead, so the source file's body does not lose content. */
function assertPortableMarkdown(markdown: string) {
  let tree: MarkdownNode;

  try {
    tree = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(markdown) as MarkdownNode;
  } catch {
    throw new PortableTemplateError('unsupported');
  }
  const stack = [{ node: tree, depth: 0, hasMark: false }];
  let count = 0;

  while (stack.length) {
    const current = stack.pop();

    if (!current) break;
    const { node, depth, hasMark } = current;
    const allowed = allowedChildren[node.type];

    if (!allowed || depth > MAX_DEPTH || ++count > MAX_NODES ||
      (node.type === 'link' && (!getPortableHttpUrl(node.url) || Boolean(node.title))) ||
      (node.type === 'code' && Boolean(node.meta)) ||
      (node.type === 'inlineCode' && hasMark) ||
      (node.type === 'paragraph' && ['---', '***', '___'].includes(extractTextFromMDAST(node)))) {
      throw new PortableTemplateError('unsupported');
    }
    const nextHasMark = hasMark || ['strong', 'emphasis', 'delete'].includes(node.type);

    for (const child of node.children ?? []) {
      if (!allowed.includes(child.type)) throw new PortableTemplateError('unsupported');
      stack.push({ node: child, depth: depth + 1, hasMark: nextHasMark });
    }
  }
}

export function encodePortableMarkdown(markdown: string, documentId: string): number[] {
  // The paste parser would reinterpret those lines as bullet marks. Native
  // uses Markdown syntax here, so leave such files unchanged instead.
  if (/^[ \t]*[•◦▪⁃–—]/m.test(markdown)) throw new PortableTemplateError('unsupported');
  assertPortableMarkdown(markdown);
  const blocks = parseMarkdown(markdown);

  if (!blocks.length) throw new PortableTemplateError('unsupported');
  const doc = new Y.Doc({ guid: documentId }) as YDoc;

  try {
    initializeDocumentStructure(doc, false, documentId);
    const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;

    doc.transact(() => slateContentInsertToYData(getPageId(root), 0, blocks.map(parsedBlockToSlateElement), doc));

    if (readTemplateDocumentEmptiness(doc) !== false) throw new PortableTemplateError('unsupported');
    const bytes = encodeTemplateDocumentSnapshot(doc);

    if (bytes.length > 1024 * 1024) throw new PortableTemplateError('unsupported');
    return bytes;
  } finally {
    doc.destroy();
  }
}
