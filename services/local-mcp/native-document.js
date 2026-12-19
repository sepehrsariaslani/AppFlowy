import { randomBytes } from 'node:crypto';
import { nativeRevision, requireRevision } from './native-revision.js';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const blockId = () => randomBytes(6).toString('base64url');
const markdownTypes = new Set(['paragraph', 'heading', 'quote', 'todo_list', 'bulleted_list', 'numbered_list', 'code']);
const textTypes = new Set([...markdownTypes, 'toggle_list', 'callout']);
const containerTypes = new Set(['toggle_list', 'callout', 'quote', 'todo_list', 'bulleted_list', 'numbered_list']);
const structuralTypes = new Set(['simple_columns', 'simple_column', 'simple_table', 'simple_table_row', 'simple_table_cell']);
const structuralParents = new Set(['simple_columns', 'simple_table', 'simple_table_row']);
const defaultCalloutData = () => ({
  icon: JSON.stringify({ groupName: 'mail', iconName: 'chat-bubble-typing-oval', color: '' }),
  icon_type: 'icon', version: 1,
});

const markdownPunctuation = /[!-/:-@\[-`{-~]/;

function decodeMarkdownText(text) {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length && markdownPunctuation.test(text[i + 1])) {
      result += text[++i];
    } else {
      if ('*`_[]<>~|'.includes(ch)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب‌بندی درون متن Markdown پشتیبانی نمی‌شود.');
      result += ch;
    }
  }
  return result;
}

// A deliberately bounded Markdown subset maps to the editor's simple blocks.
// Parse a bounded inline subset into the same Y.Text attributes used by the
// editor. Unsupported syntax remains literal, and unsafe links are rejected.
export function parseInlineMarkdown(input) {
  const runs = [];
  function emit(text, attributes) {
    if (!text) return;
    const previous = runs.at(-1);
    if (previous && JSON.stringify(previous.attributes ?? {}) === JSON.stringify(attributes)) previous.text += text;
    else runs.push({ text, ...(Object.keys(attributes).length ? { attributes } : {}) });
  }
  function parse(text, attributes = {}, depth = 0) {
    if (depth > 4) throw new ToolError('LIMIT_EXCEEDED', 'قالب‌بندی متن بیش از حد تو در تو است.');
    let plain = '';
    const flush = () => { emit(plain, attributes); plain = ''; };
    for (let i = 0; i < text.length;) {
      if (text[i] === '\\' && i + 1 < text.length && markdownPunctuation.test(text[i + 1])) {
        plain += text[i + 1]; i += 2; continue;
      }
      const link = text.slice(i).match(/^\[([^\]\n]+)\]\(([^\s()]+)\)/);
      if (link) {
        if (!validRichAttributes({ href: link[2] })) throw new ToolError('VALIDATION_ERROR', 'پیوند Markdown معتبر نیست.');
        flush(); parse(link[1], { ...attributes, href: link[2] }, depth + 1); i += link[0].length; continue;
      }
      const mark = [['**', 'bold'], ['__', 'bold'], ['~~', 'strikethrough'], ['`', 'code'], ['*', 'italic'], ['_', 'italic']]
        .find(([delimiter]) => text.startsWith(delimiter, i) && text.indexOf(delimiter, i + delimiter.length) > i + delimiter.length);
      if (mark) {
        const [delimiter, attribute] = mark, end = text.indexOf(delimiter, i + delimiter.length);
        flush();
        const inner = text.slice(i + delimiter.length, end), next = { ...attributes, [attribute]: true };
        if (attribute === 'code') emit(inner, next); else parse(inner, next, depth + 1);
        i = end + delimiter.length; continue;
      }
      plain += text[i++];
    }
    flush();
  }
  parse(input);
  return runs;
}

export function parseSimpleMarkdown(markdown, { inline = false } = {}) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n'), blocks = [];
  let paragraph = [];
  const block = (type, text, extra = {}) => {
    if (!inline || type === 'code') return { type, ...extra, text: decodeMarkdownText(text) };
    const runs = parseInlineMarkdown(text);
    return { type, ...extra, text: runs.map((r) => r.text).join(''), runs };
  };
  const flush = () => {
    if (paragraph.length) { blocks.push(block('paragraph', paragraph.join('\n'))); paragraph = []; }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    if (line === '```') {
      flush();
      const code = [];
      while (++i < lines.length && lines[i] !== '```') code.push(lines[i]);
      if (i === lines.length) throw new ToolError('VALIDATION_ERROR', 'بلوک کد Markdown بسته نشده است.');
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    if (/^```|^~~~|^\s|^#{4,}\s/.test(line)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'این ساختار Markdown پشتیبانی نمی‌شود.');
    }
    let match;
    if ((match = line.match(/^(#{1,3})\s+(.+)$/))) {
      flush(); blocks.push(block('heading', match[2], { level: match[1].length }));
    } else if (/^(---+|\*\*\*+|___+)$/.test(line)) {
      flush(); blocks.push({ type: 'divider' });
    } else if ((match = line.match(/^[-*] \[([ xX])\] (.*)$/))) {
      flush(); blocks.push(block('todo_list', match[2], { checked: match[1].toLowerCase() === 'x' }));
    } else if ((match = line.match(/^[-*+] (.*)$/))) {
      flush(); blocks.push(block('bulleted_list', match[1]));
    } else if ((match = line.match(/^\d+\. (.*)$/))) {
      flush(); blocks.push(block('numbered_list', match[1]));
    } else if (line.startsWith('> ')) {
      flush();
      const quote = [line.slice(2)];
      while (i + 1 < lines.length && lines[i + 1].startsWith('> ')) quote.push(lines[++i].slice(2));
      blocks.push(block('quote', quote.join('\n')));
    } else paragraph.push(line);
  }
  flush();
  if (!blocks.length || blocks.length > 100) throw new ToolError('LIMIT_EXCEEDED', 'Markdown باید بین ۱ تا ۱۰۰ بلاک داشته باشد.');
  return blocks;
}

export function exportSimpleMarkdown(state) {
  const escape = (text) => [...text].map((ch) => markdownPunctuation.test(ch) ? '\\' + ch : ch).join('');
  const output = [];
  for (const id of state.rootChildren.toArray()) {
    if (output.length >= 100) throw new ToolError('LIMIT_EXCEEDED', 'خروجی Markdown تا ۱۰۰ بلاک پشتیبانی می‌شود.');
    const info = describeNativeBlock(state, id);
    const block = state.blocks.get(id), text = state.texts.get(block.get('external_id'));
    if (info.parent_id !== state.rootId || info.children.length || !markdownTypes.has(info.type) && info.type !== 'divider' ||
        textTypes.has(info.type) && !(text instanceof Y.Text) ||
        text instanceof Y.Text && (text.length > 100000 || text.toDelta().some((part) =>
          typeof part.insert !== 'string' || Object.keys(part.attributes ?? {}).length))) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'سند دارای بلاک تو در تو یا قالب‌بندی پشتیبانی‌نشده است.');
    }
    const value = text instanceof Y.Text ? text.toString() : '';
    const allowed = info.type === 'heading' ? ['level'] : info.type === 'todo_list' ? ['checked'] : [];
    if (Object.keys(info.data).some((key) => !allowed.includes(key)) ||
        !['paragraph', 'quote', 'code'].includes(info.type) && value.includes('\n')) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'تنظیمات این بلاک در Markdown ساده قابل تبدیل نیست.');
    }
    if (info.type === 'divider') output.push('---');
    else if (info.type === 'code') {
      if (value.includes('```')) throw new ToolError('UNSUPPORTED_CAPABILITY', 'متن کد دارای جداکننده Markdown است.');
      output.push('```\n' + value + '\n```');
    } else if (info.type === 'heading') {
      const level = Number(info.data.level ?? 1);
      if (![1, 2, 3].includes(level)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'سطح عنوان پشتیبانی نمی‌شود.');
      output.push('#'.repeat(level) + ' ' + escape(value));
    } else if (info.type === 'todo_list') output.push('- [' + (info.data.checked ? 'x' : ' ') + '] ' + escape(value));
    else if (info.type === 'bulleted_list') output.push('- ' + escape(value));
    else if (info.type === 'numbered_list') output.push('1. ' + escape(value));
    else if (info.type === 'quote') output.push(value.split('\n').map((line) => '> ' + escape(line)).join('\n'));
    else {
      if (!value || /\n\s*\n/.test(value) || /^\s/m.test(value)) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'پاراگراف در Markdown ساده قابل تبدیل نیست.');
      }
      output.push(value.split('\n').map(escape).join('\n'));
    }
  }
  const markdown = output.join('\n\n');
  if (markdown.length > 50000) throw new ToolError('LIMIT_EXCEEDED', 'خروجی Markdown از سقف ۵۰ هزار نویسه بیشتر است.');
  return markdown;
}

// History previews use the same Yjs update format as the web editor.
export function readDocumentVersion(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 2 * 1024 * 1024) {
    throw new ToolError('UPSTREAM_ERROR', 'نسخه سند معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
    return documentVersionBlocks(doc);
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError('VERSION_CONFLICT', 'ساختار نسخه سند کامل یا سازگار نیست.');
  } finally { doc.destroy(); }
}

// Keep the same size limit as a serialized version when reading a live document.
export function readNativeDocumentBlocks(doc, limits) {
  if (Y.encodeStateAsUpdate(doc).byteLength > 2 * 1024 * 1024) {
    throw new ToolError('UPSTREAM_ERROR', 'نسخه سند معتبر نیست.', true);
  }
  try { return documentVersionBlocks(doc, limits); }
  catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError('VERSION_CONFLICT', 'ساختار نسخه سند کامل یا سازگار نیست.');
  }
}

function documentVersionBlocks(doc, { maxBlocks = 500, maxCharacters = 100000 } = {}) {
  const document = doc.getMap('data').get('document');
  const blocks = document instanceof Y.Map && document.get('blocks');
  const meta = document instanceof Y.Map && document.get('meta');
  const children = meta instanceof Y.Map && meta.get('children_map');
  const texts = meta instanceof Y.Map && meta.get('text_map');
  const rootId = document instanceof Y.Map && document.get('page_id');
  const root = blocks instanceof Y.Map && blocks.get(rootId);
  if (doc.store.pendingStructs || doc.store.pendingDs || !(root instanceof Y.Map) || root.get('ty') !== 'page' ||
      !(children instanceof Y.Map) || !(texts instanceof Y.Map)) throw new Error('invalid');
  const result = [], seen = new Set([rootId]);
  let characters = 0, truncated = false;
  function visit(parent, depth) {
    const list = children.get(parent.get('children'));
    if (!(list instanceof Y.Array) || depth > 20) throw new Error('invalid children');
    for (const id of list.toArray()) {
      if (result.length >= maxBlocks || characters >= maxCharacters) { truncated = true; return; }
      const block = blocks.get(id);
      if (typeof id !== 'string' || seen.has(id) || !(block instanceof Y.Map) || block.get('parent') !== parent.get('id')) throw new Error('invalid block');
      seen.add(id);
      const text = texts.get(block.get('external_id'));
      const value = text instanceof Y.Text ? text.toString() : '';
      const clipped = value.slice(0, maxCharacters - characters);
      characters += clipped.length;
      if (clipped.length !== value.length) truncated = true;
      let data = {};
      try { data = JSON.parse(block.get('data') ?? '{}'); } catch { throw new Error('invalid data'); }
      result.push({ id, parent_id: parent.get('id'), type: block.get('ty'), text: clipped, data });
      if (children.has(block.get('children'))) visit(block, depth + 1);
    }
  }
  visit(root, 0);
  return { blocks: result, truncated };
}

// Restoring through the block editor is lossless only for these plain root
// blocks. Reject richer history before removing any current content.
export function readSimpleDocumentVersion(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 2 * 1024 * 1024) {
    throw new ToolError('UPSTREAM_ERROR', 'نسخه سند معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bytes);
    const document = doc.getMap('data').get('document');
    const blocks = document instanceof Y.Map && document.get('blocks');
    const meta = document instanceof Y.Map && document.get('meta');
    const children = meta instanceof Y.Map && meta.get('children_map');
    const texts = meta instanceof Y.Map && meta.get('text_map');
    const rootId = document instanceof Y.Map && document.get('page_id');
    const root = blocks instanceof Y.Map && blocks.get(rootId);
    const roots = root instanceof Y.Map && children instanceof Y.Map && children.get(root.get('children'));
    if (doc.store.pendingStructs || doc.store.pendingDs || !(root instanceof Y.Map) || root.get('ty') !== 'page' ||
        !(roots instanceof Y.Array) || !(texts instanceof Y.Map) || roots.length < 1 || roots.length > 100) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'نسخه باید شامل ۱ تا ۱۰۰ بلاک ساده باشد.');
    }
    const state = { doc, blocks, children, texts, rootId, rootChildren: roots };
    const ids = roots.toArray();
    if (new Set(ids).size !== ids.length) throw new ToolError('VERSION_CONFLICT', 'ساختار نسخه سند معتبر نیست.');
    const result = ids.map((id) => {
      const info = simpleNativeBlock(state, id);
      if (info.parent_id !== rootId || !markdownTypes.has(info.type) && !['divider', 'math_equation'].includes(info.type)) {
        throw new ToolError('UNSUPPORTED_CAPABILITY', 'بلاک پیچیده در نسخه سند پشتیبانی نمی‌شود.');
      }
      return blockInput(info);
    });
    validateNativeBlocks(result);
    return result;
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError('VERSION_CONFLICT', 'ساختار نسخه سند کامل یا سازگار نیست.');
  } finally { doc.destroy(); }
}

export async function readNativeDocument({ cloud, token, workspaceId, pageId, rowSource, write = false, includeRevision = true }) {
  const permission = await cloud('/api/workspace/' + workspaceId + '/collab/' + pageId + '/permission?collab_type=0', token);
  if (permission?.object_id !== pageId || permission.collab_type !== 0 || !permission.can_read || write && !permission.can_write) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز لازم برای سند تأیید نشد.');
  }
  const query = new URLSearchParams({ collab_type: '0', ...(rowSource ? {
    database_id: rowSource.databaseId, row_id: rowSource.rowId, row_document_id: pageId,
  } : {}) });
  const state = await cloud('/api/workspace/v1/' + workspaceId + '/collab/' + pageId + '?' + query, token);
  if (state?.object_id !== pageId || ![0, 1].includes(state.version) || !Array.isArray(state.doc_state) ||
      !state.doc_state.length || state.doc_state.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) {
    throw new ToolError('UPSTREAM_ERROR', 'وضعیت همگام‌سازی سند معتبر نیست.', true);
  }
  const doc = new Y.Doc();
  try {
    (state.version === 1 ? Y.applyUpdateV2 : Y.applyUpdate)(doc, Uint8Array.from(state.doc_state));
    const document = doc.getMap('data').get('document');
    if (doc.store.pendingStructs || doc.store.pendingDs || !(document instanceof Y.Map)) throw new Error('incomplete');
    const pageId = document.get('page_id');
    const blocks = document.get('blocks');
    const meta = document.get('meta');
    const children = meta instanceof Y.Map && meta.get('children_map');
    const texts = meta instanceof Y.Map && meta.get('text_map');
    const root = blocks instanceof Y.Map && blocks.get(pageId);
    const rootChildren = root instanceof Y.Map && children instanceof Y.Map && children.get(root.get('children'));
    if (!(root instanceof Y.Map) || root.get('ty') !== 'page' || !(rootChildren instanceof Y.Array) || !(texts instanceof Y.Map)) {
      throw new Error('invalid structure');
    }
    return { doc, blocks, children, texts, rootId: pageId, rootChildren,
      revision: write || includeRevision ? nativeRevision(doc) : undefined };
  } catch {
    doc.destroy();
    throw new ToolError('VERSION_CONFLICT', 'ساختار همگام‌سازی سند کامل یا سازگار نیست.', true);
  }
}

// Read explicit page mentions and subpage blocks in the live document tree.
// Person mentions can also carry page_id, so their type must be checked.
export function findNativePageReferences(state, targetId) {
  const found = [], seen = new Set([state.rootId]);
  let truncated = false;
  function visit(parentId, list, depth) {
    if (!(list instanceof Y.Array) || depth > 50) throw new ToolError('VERSION_CONFLICT', 'ساختار بلاک‌های سند معتبر نیست.');
    for (const id of list.toArray()) {
      if (seen.size >= 5000 || found.length >= 100) { truncated = true; return; }
      const block = state.blocks.get(id);
      if (typeof id !== 'string' || seen.has(id) || !(block instanceof Y.Map) || block.get('parent') !== parentId) {
        throw new ToolError('VERSION_CONFLICT', 'ساختار بلاک‌های سند معتبر نیست.');
      }
      seen.add(id);
      const type = block.get('ty');
      let matches = false;
      if (type === 'sub_page') {
        let data = block.get('data');
        if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = null; } }
        if (data instanceof Y.Map) data = data.toJSON();
        matches = data?.view_id === targetId;
      }
      const text = state.texts.get(block.get('external_id'));
      if (text instanceof Y.Text) {
        matches ||= text.toDelta().some(({ attributes }) => {
          let mention = attributes?.mention;
          if (typeof mention === 'string') { try { mention = JSON.parse(mention); } catch { return false; } }
          return ['page', 'childPage'].includes(mention?.type) && mention.page_id === targetId;
        });
      }
      if (matches) found.push({ block_id: id, type });
      const childId = block.get('children');
      if (childId) visit(id, state.children.get(childId), depth + 1);
    }
  }
  visit(state.rootId, state.rootChildren, 0);
  return { references: found, truncated };
}

export function containsDocumentBlock(state, id) {
  const seen = new Set();
  while (id !== state.rootId && !seen.has(id) && seen.size < 50) {
    seen.add(id);
    const block = state.blocks.get(id);
    if (!(block instanceof Y.Map)) return false;
    const parentId = block.get('parent');
    const parent = state.blocks.get(parentId);
    const children = parent instanceof Y.Map && state.children.get(parent.get('children'));
    if (!(children instanceof Y.Array) || !children.toArray().includes(id)) return false;
    id = parentId;
  }
  return id === state.rootId && seen.size > 0;
}

function childrenOf(state, parentId) {
  if (parentId === state.rootId) return state.rootChildren;
  const parent = describeNativeBlock(state, parentId);
  if (!containerTypes.has(parent.type) && !structuralTypes.has(parent.type)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'این نوع بلاک میزبان فرزند نیست.');
  }
  const list = state.children.get(state.blocks.get(parentId).get('children'));
  if (!(list instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'فهرست فرزندان بلاک معتبر نیست.');
  return list;
}

export function validateNativeBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > 100) {
    throw new ToolError('VALIDATION_ERROR', 'بین ۱ تا ۱۰۰ بلاک لازم است.');
  }
  for (const block of blocks) {
    if (['_image', '_attachment', '_database_view'].includes(block.type)) {
      if (!block.nativeData || typeof block.nativeData !== 'object') throw new ToolError('VALIDATION_ERROR', 'داده بلاک معتبر نیست.');
      continue;
    }
    if (block.type === 'table') {
      const width = block.rows?.[0]?.length;
      if (!Array.isArray(block.rows) || !block.rows.length || block.rows.length > 10 || !width || width > 10 ||
          block.rows.length * width > 40 || block.rows.some((row) => !Array.isArray(row) || row.length !== width ||
            row.some((cell) => typeof cell !== 'string' || cell.length > 10000)) ||
          Object.keys(block).some((key) => !['type', 'rows', 'header_row', 'header_column'].includes(key)) ||
          block.header_row !== undefined && typeof block.header_row !== 'boolean' ||
          block.header_column !== undefined && typeof block.header_column !== 'boolean') {
        throw new ToolError('VALIDATION_ERROR', 'ساختار جدول معتبر نیست.');
      }
      continue;
    }
    if (!textTypes.has(block.type) && !['divider', 'math_equation'].includes(block.type)) throw new ToolError('UNSUPPORTED_CAPABILITY', 'نوع بلاک پشتیبانی نمی‌شود.');
    if (textTypes.has(block.type) && typeof block.text !== 'string' || !textTypes.has(block.type) && block.text !== undefined) {
      throw new ToolError('VALIDATION_ERROR', 'متن بلاک معتبر نیست.');
    }
    if (block.level !== undefined && block.type !== 'heading' || block.checked !== undefined && block.type !== 'todo_list' ||
        block.formula !== undefined && block.type !== 'math_equation') {
      throw new ToolError('VALIDATION_ERROR', 'تنظیمات بلاک با نوع آن سازگار نیست.');
    }
    if (block.runs !== undefined && (!textTypes.has(block.type) || block.type === 'code' ||
        !Array.isArray(block.runs) || block.runs.length > 1000 ||
        block.runs.some((run) => !run || typeof run.text !== 'string' || !validRichAttributes(run.attributes ?? {})) ||
        block.runs.map((run) => run.text).join('') !== block.text)) {
      throw new ToolError('VALIDATION_ERROR', 'قالب‌بندی متن بلاک معتبر نیست.');
    }
    if (block.type === 'math_equation') validateEquation(block.formula);
  }
}

function validateEquation(formula) {
  if (typeof formula !== 'string' || !formula.trim() || formula.length > 10000) {
    throw new ToolError('VALIDATION_ERROR', 'فرمول ریاضی باید بین ۱ تا ۱۰۰۰۰ نویسه باشد.');
  }
}

export function appendNativeBlocks(state, blocks, parentId = state.rootId) {
  if (parentId !== state.rootId && blocks.some((block) => block.type === 'table')) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'جدول فقط در سطح اصلی سند قابل درج است.');
  }
  if (parentId !== state.rootId && structuralParents.has(describeNativeBlock(state, parentId).type)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'چیدمان ستون فقط می‌تواند ستون داشته باشد.');
  }
  const children = childrenOf(state, parentId);
  validateNativeBlocks(blocks);
  // Match the web editor's block, child-list and text-map representation.
  const ids = [];
  state.doc.transact(() => {
    for (const block of blocks) {
      if (['_image', '_attachment', '_database_view'].includes(block.type)) {
        if (parentId !== state.rootId) throw new ToolError('UNSUPPORTED_CAPABILITY', 'این بلاک فقط در سطح اصلی قابل درج است.');
        let id;
        do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id));
        const entry = new Y.Map();
        entry.set('id', id); entry.set('ty', block.nativeType); entry.set('parent', parentId); entry.set('children', id);
        entry.set('data', JSON.stringify(block.nativeData));
        state.blocks.set(id, entry); state.children.set(id, new Y.Array()); children.push([id]); ids.push(id);
        continue;
      }
      if (block.type === 'table') {
        ids.push(createNativeSimpleTable(state, block.rows, undefined, block.header_row ?? false, block.header_column ?? false).block_id);
        continue;
      }
      let id;
      do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id) || state.texts.has(id));
      const entry = new Y.Map();
      entry.set('id', id);
      entry.set('ty', block.type);
      entry.set('parent', parentId);
      entry.set('children', id);
      const data = block.type === 'heading' ? { level: block.level ?? 1 }
        : block.type === 'todo_list' ? { checked: block.checked ?? false }
          : block.type === 'toggle_list' ? { collapsed: false }
            : block.type === 'callout' ? defaultCalloutData()
              : block.type === 'math_equation' ? { formula: block.formula } : {};
      entry.set('data', JSON.stringify(data));
      state.blocks.set(id, entry);
      state.children.set(id, new Y.Array());
      if (textTypes.has(block.type)) {
        entry.set('external_id', id);
        entry.set('external_type', 'text');
        const text = new Y.Text();
        state.texts.set(id, text);
        if (block.runs) text.applyDelta(block.runs.filter((run) => run.text.length).map((run) => ({
          insert: run.text, attributes: run.attributes ?? {},
        })), { sanitize: false });
        else if (block.text) text.insert(0, block.text);
      }
      children.push([id]);
      ids.push(id);
    }
  }, 'hambaft-mcp');
  return ids;
}

// Column containers use the same structure as the web editor. Their children
// must be columns, and each column must contain at least one editable block.
export function createNativeColumnLayout(state, columns, afterId = undefined) {
  if (!Array.isArray(columns) || columns.length < 2 || columns.length > 4 ||
      columns.some((column) => !column || !Array.isArray(column.blocks) || !column.blocks.length || column.blocks.length > 20)) {
    throw new ToolError('VALIDATION_ERROR', '۲ تا ۴ ستون با ۱ تا ۲۰ بلاک در هر ستون لازم است.');
  }
  for (const column of columns) validateNativeBlocks(column.blocks);
  if (columns.flatMap((column) => column.blocks).reduce((sum, block) => sum + (block.text?.length ?? 0), 0) > 100000) {
    throw new ToolError('LIMIT_EXCEEDED', 'متن چیدمان از سقف ۱۰۰ هزار نویسه بیشتر است.');
  }
  const roots = state.rootChildren.toArray();
  if (afterId !== undefined && roots.filter((id) => id === afterId).length !== 1) {
    throw new ToolError('VALIDATION_ERROR', 'بلاک محل درج باید در سطح اصلی سند باشد.');
  }
  function container(type, parent, data) {
    let id;
    do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id) || state.texts.has(id));
    const block = new Y.Map();
    block.set('id', id); block.set('ty', type); block.set('parent', parent); block.set('children', id);
    block.set('data', JSON.stringify(data));
    state.blocks.set(id, block); state.children.set(id, new Y.Array());
    return id;
  }
  let result;
  state.doc.transact(() => {
    const id = container('simple_columns', state.rootId, {}), columnIds = [], blockIds = [];
    state.rootChildren.insert(afterId === undefined ? roots.length : roots.indexOf(afterId) + 1, [id]);
    for (const column of columns) {
      const columnId = container('simple_column', id, { ratio: 1 / columns.length });
      state.children.get(id).push([columnId]);
      const ids = appendNativeBlocks(state, column.blocks);
      state.rootChildren.delete(state.rootChildren.length - ids.length, ids.length);
      for (const blockId of ids) state.blocks.get(blockId).set('parent', columnId);
      state.children.get(columnId).push(ids);
      columnIds.push(columnId); blockIds.push(ids);
    }
    result = { block_id: id, column_ids: columnIds, block_ids: blockIds };
  }, 'hambaft-mcp');
  return result;
}

// Build the editor's simple-table hierarchy with a paragraph in each cell.
export function createNativeSimpleTable(state, rows, afterId = undefined, headerRow = false, headerColumn = false) {
  const width = Array.isArray(rows?.[0]) ? rows[0].length : 0;
  if (!Array.isArray(rows) || !rows.length || rows.length > 10 || !width || width > 10 || rows.length * width > 40 ||
      rows.some((row) => !Array.isArray(row) || row.length !== width || row.some((cell) => typeof cell !== 'string' || cell.length > 10000)) ||
      rows.flat().reduce((n, cell) => n + cell.length, 0) > 100000 || typeof headerRow !== 'boolean' || typeof headerColumn !== 'boolean') {
    throw new ToolError('VALIDATION_ERROR', 'جدول باید مستطیلی، حداکثر ۴۰ سلول و دارای متن معتبر باشد.');
  }
  const roots = state.rootChildren.toArray();
  if (afterId !== undefined && roots.filter((id) => id === afterId).length !== 1) {
    throw new ToolError('VALIDATION_ERROR', 'محل درج جدول باید در سطح اصلی سند باشد.');
  }
  function container(type, parent, data) {
    let id;
    do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id) || state.texts.has(id));
    const block = new Y.Map();
    block.set('id', id); block.set('ty', type); block.set('parent', parent); block.set('children', id);
    block.set('data', JSON.stringify(data)); state.blocks.set(id, block); state.children.set(id, new Y.Array());
    return id;
  }
  let result;
  state.doc.transact(() => {
    const id = container('simple_table', state.rootId, { enable_header_row: headerRow, enable_header_column: headerColumn });
    state.rootChildren.insert(afterId === undefined ? roots.length : roots.indexOf(afterId) + 1, [id]);
    const rowIds = [], cellIds = [];
    for (const [r, values] of rows.entries()) {
      const row = container('simple_table_row', id, {}), cells = [];
      state.children.get(id).push([row]); rowIds.push(row);
      for (const [c, value] of values.entries()) {
        const cell = container('simple_table_cell', row, { isHeader: headerRow && r === 0 || headerColumn && c === 0 });
        state.children.get(row).push([cell]); cells.push(cell);
        const [paragraph] = appendNativeBlocks(state, [{ type: 'paragraph', text: value }], cell);
      }
      cellIds.push(cells);
    }
    result = { block_id: id, row_ids: rowIds, cell_ids: cellIds };
  }, 'hambaft-mcp');
  return result;
}

export async function appendDocumentBlocks(context, blocks, expectedRevision) {
  return mutateDocument(context, expectedRevision, (state) => ({ block_ids: appendNativeBlocks(state, blocks) }));
}

export function updateNativeBlock(state, blockId, text) {
  const block = state.blocks.get(blockId);
  if (!(block instanceof Y.Map) || !textTypes.has(block.get('ty')) || block.get('external_type') !== 'text') {
    throw new ToolError('RESOURCE_NOT_FOUND', 'بلاک متنی پیدا نشد.');
  }
  const value = state.texts.get(block.get('external_id'));
  if (!(value instanceof Y.Text) || value.toDelta().some((part) => typeof part.insert !== 'string' || Object.keys(part.attributes ?? {}).length)) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'ویرایش مستقیم متن قالب‌دار یا دارای اشاره پشتیبانی نمی‌شود.');
  }
  state.doc.transact(() => {
    if (value.length) value.delete(0, value.length);
    if (text) value.insert(0, text);
  }, 'hambaft-mcp');
  return { block_id: blockId };
}

export async function updateDocumentBlock(context, blockId, text, expectedRevision) {
  return mutateDocument(context, expectedRevision, (state) => updateNativeBlock(state, blockId, text));
}

const richMarks = new Set(['bold', 'italic', 'underline', 'strikethrough', 'code']);
const richTypes = new Set(['paragraph', 'heading', 'quote', 'todo_list', 'bulleted_list', 'numbered_list', 'toggle_list', 'callout']);

function validRichAttributes(attributes) {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return false;
  for (const [key, value] of Object.entries(attributes)) {
    if (richMarks.has(key)) {
      if (value !== true) return false;
    } else if (key === 'font_color') {
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return false;
    } else if (key === 'href') {
      if (typeof value !== 'string' || value.length > 2048) return false;
      try {
        const url = new URL(value);
        if (!['https:', 'http:', 'mailto:'].includes(url.protocol) || url.username || url.password) return false;
      } catch { return false; }
    } else return false;
  }
  return true;
}

export function readNativeRichText(state, id) {
  const info = describeNativeBlock(state, id);
  const block = state.blocks.get(id);
  const text = state.texts.get(block.get('external_id'));
  if (!richTypes.has(info.type) || block.get('external_type') !== 'text' || !(text instanceof Y.Text) || text.length > 100000) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'این بلاک متن قالب‌دار پشتیبانی‌شده ندارد.');
  }
  const runs = text.toDelta();
  if (runs.length > 1000 || runs.some((run) => typeof run.insert !== 'string' ||
      !validRichAttributes(run.attributes ?? {}))) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'بلاک دارای اشاره، نظر یا قالب‌بندی پشتیبانی‌نشده است.');
  }
  return runs.map(({ insert, attributes }) => ({ text: insert, ...(attributes && Object.keys(attributes).length ? { attributes } : {}) }));
}

export function setNativeRichText(state, id, runs) {
  // Refuse to discard editor metadata that this tool cannot preserve.
  readNativeRichText(state, id);
  if (!Array.isArray(runs) || runs.length > 1000 || runs.some((run) => !run ||
      typeof run.text !== 'string' || !validRichAttributes(run.attributes ?? {})) ||
      runs.reduce((length, run) => length + run.text.length, 0) > 100000) {
    throw new ToolError('VALIDATION_ERROR', 'متن یا قالب‌بندی ورودی معتبر نیست.');
  }
  const block = state.blocks.get(id);
  const text = state.texts.get(block.get('external_id'));
  state.doc.transact(() => {
    if (text.length) text.delete(0, text.length);
    text.applyDelta(runs.filter((run) => run.text.length).map((run) => ({
      insert: run.text, attributes: run.attributes ?? {},
    })), { sanitize: false });
  }, 'hambaft-mcp');
  return { block_id: id };
}

export async function setDocumentRichText(context, blockId, runs, expectedRevision) {
  return mutateDocument(context, expectedRevision, (state) => setNativeRichText(state, blockId, runs));
}

export function describeNativeBlock(state, id) {
  if (!containsDocumentBlock(state, id)) throw new ToolError('RESOURCE_NOT_FOUND', 'بلاک در سند پیدا نشد.');
  const block = state.blocks.get(id);
  let data;
  try { data = JSON.parse(block.get('data') ?? '{}'); } catch { throw new ToolError('VERSION_CONFLICT', 'داده بلاک معتبر نیست.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ToolError('VERSION_CONFLICT', 'داده بلاک معتبر نیست.');
  const children = state.children.get(block.get('children'));
  if (children !== undefined && !(children instanceof Y.Array)) throw new ToolError('VERSION_CONFLICT', 'فرزندان بلاک معتبر نیستند.');
  const text = state.texts.get(block.get('external_id'));
  return { id, parent_id: block.get('parent'), type: block.get('ty'), data,
    text: text instanceof Y.Text ? text.toString().slice(0, 100000) : null,
    children: children instanceof Y.Array ? children.toArray() : [] };
}

// Moving across parents is limited to simple leaves. Sibling reordering keeps
// the whole subtree intact and never changes its external references.
export function moveNativeRootBlock(state, id, afterId = null, parentId, includeChildren = false) {
  const info = describeNativeBlock(state, id);
  const destination = parentId ?? info.parent_id;
  const source = childrenOf(state, info.parent_id), target = childrenOf(state, destination);
  const ids = source.toArray(), targets = target.toArray();
  if (['simple_column', 'simple_table_row', 'simple_table_cell'].includes(info.type) ||
      destination !== state.rootId && structuralParents.has(describeNativeBlock(state, destination).type) ||
      destination !== info.parent_id && info.parent_id !== state.rootId &&
      ['simple_column', 'simple_table_cell'].includes(describeNativeBlock(state, info.parent_id).type) && ids.length === 1) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار ستون باید حداقل یک بلاک در هر ستون داشته باشد.');
  }
  if (ids.filter((item) => item === id).length !== 1 || afterId === id ||
      afterId !== null && targets.filter((item) => item === afterId).length !== 1 || destination === id ||
      destination !== info.parent_id && targets.includes(id)) {
    throw new ToolError('VALIDATION_ERROR', 'بلاک یا مقصد جابه‌جایی معتبر نیست.');
  }
  if (destination !== info.parent_id) {
    if (['image', 'file', 'grid', 'board', 'calendar', 'list', 'gallery', 'feed', 'timeline',
      'simple_columns', 'simple_table'].includes(info.type) && destination !== state.rootId) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'انتقال این بلاک به درون بلاک دیگر پشتیبانی نمی‌شود.');
    }
    if (includeChildren) simpleNativeTree(state, id, true);
    else simpleNativeBlock(state, id, false, true);
    let ancestor = destination;
    for (let depth = 0; ancestor !== state.rootId && depth < 50; depth++) {
      if (ancestor === id) throw new ToolError('VALIDATION_ERROR', 'بلاک را نمی‌توان به فرزند خود منتقل کرد.');
      ancestor = describeNativeBlock(state, ancestor).parent_id;
    }
    if (ancestor !== state.rootId) throw new ToolError('VERSION_CONFLICT', 'ساختار والد بلاک معتبر نیست.');
  }
  const from = ids.indexOf(id), remaining = targets.filter((item) => item !== id);
  const to = afterId === null ? 0 : remaining.indexOf(afterId) + 1;
  state.doc.transact(() => {
    source.delete(from, 1);
    target.insert(to, [id]);
    if (destination !== info.parent_id) state.blocks.get(id).set('parent', destination);
  }, 'hambaft-mcp');
  return { block_id: id };
}

export function insertNativeRootBlocks(state, blocks, afterId = null, parentId = state.rootId) {
  const children = childrenOf(state, parentId), before = children.toArray();
  if (afterId !== null && !before.includes(afterId)) {
    throw new ToolError('VALIDATION_ERROR', 'بلاک مقصد در این سطح سند نیست.');
  }
  if (afterId !== null) describeNativeBlock(state, afterId);
  const ids = appendNativeBlocks(state, blocks, parentId);
  state.doc.transact(() => {
    children.delete(before.length, ids.length);
    children.insert(afterId === null ? 0 : before.indexOf(afterId) + 1, ids);
  }, 'hambaft-mcp');
  return { block_ids: ids };
}

export function simpleNativeBlock(state, id, allowChildren = false, forReplacement = false) {
  const info = describeNativeBlock(state, id);
  const block = state.blocks.get(id);
  const text = state.texts.get(block.get('external_id'));
  if (forReplacement && ['image', 'file', 'grid', 'board', 'calendar', 'list', 'gallery', 'feed', 'timeline'].includes(info.type)) {
    const childKey = block.get('children');
    const allowed = info.type === 'image' ? ['url', 'image_type', 'caption', 'name', 'source', 'width', 'height', 'align', 'link']
      : info.type === 'file' ? ['url', 'url_type', 'name', 'uploaded_at'] : ['parent_id', 'view_id', 'view_ids', 'database_id'];
    if (info.parent_id !== state.rootId || info.children.length || typeof childKey !== 'string' ||
        !(state.children.get(childKey) instanceof Y.Array) || block.get('external_id') != null ||
        Object.keys(info.data).some((key) => !allowed.includes(key)) ||
        [...state.blocks.values()].some((other) => other !== block && other instanceof Y.Map && other.get('children') === childKey)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار بلاک پیوندی برای جایگزینی معتبر نیست.');
    }
    return info;
  }
  if (structuralTypes.has(info.type)) {
    const keys = Object.keys(info.data);
    const dataValid = info.type === 'simple_column' ? keys.every((key) => key === 'ratio') && Number.isFinite(info.data.ratio) && info.data.ratio > 0 && info.data.ratio <= 1
      : info.type === 'simple_table' ? keys.every((key) => ['enable_header_row', 'enable_header_column'].includes(key) && typeof info.data[key] === 'boolean')
      : info.type === 'simple_table_cell' ? keys.every((key) => key === 'isHeader' && typeof info.data[key] === 'boolean') : !keys.length;
    if (!allowChildren || !dataValid || block.has('external_id') || block.get('children') !== id ||
        !(state.children.get(id) instanceof Y.Array) || !childrenOf(state, info.parent_id).toArray().includes(id)) {
      throw new ToolError('UNSUPPORTED_CAPABILITY', 'ساختار ستون برای این عملیات پشتیبانی نمی‌شود.');
    }
    return info;
  }
  const allowedData = info.type === 'math_equation' ? ['formula'] : info.type === 'heading' ? ['level'] : info.type === 'todo_list' ? ['checked']
    : info.type === 'toggle_list' ? ['collapsed', 'level'] : info.type === 'callout' ? ['icon', 'icon_type', 'version', 'textColor'] : [];
  // Cloud-created blocks can have distinct IDs for their text and child list.
  // Only accept references owned by this block before removing any of them.
  const childKey = block.get('children'), textKey = block.get('external_id');
  const shared = [...state.blocks.values()].some((other) => other !== block && other instanceof Y.Map &&
    (other.get('children') === childKey || textKey && other.get('external_id') === textKey));
  if ((!textTypes.has(info.type) && !['divider', 'math_equation'].includes(info.type)) || !allowChildren && info.children.length ||
      !childrenOf(state, info.parent_id).toArray().includes(id) || Object.keys(info.data).some((key) => !allowedData.includes(key)) ||
      shared || typeof childKey !== 'string' || !(state.children.get(childKey) instanceof Y.Array) ||
      textTypes.has(info.type) && (typeof textKey !== 'string' || block.get('external_type') !== 'text') ||
      info.type === 'math_equation' && (typeof info.data.formula !== 'string' || !info.data.formula.trim() || info.data.formula.length > 10000 || info.children.length) ||
      info.type === 'heading' && info.data.level !== undefined && ![1, 2, 3].includes(info.data.level) ||
      info.type === 'todo_list' && info.data.checked !== undefined && typeof info.data.checked !== 'boolean' ||
      textTypes.has(info.type) && (!(text instanceof Y.Text) || block.get('external_type') !== 'text' ||
        text.length > 100000 || text.toDelta().some((part) => typeof part.insert !== 'string' ||
          (forReplacement ? !validRichAttributes(part.attributes ?? {}) : Object.keys(part.attributes ?? {}).length))) ||
      !textTypes.has(info.type) && block.has('external_id')) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'فقط بلاک ساده و بدون فرزند در سطح اصلی پشتیبانی می‌شود.');
  }
  return info;
}

// Validate the entire subtree before any mutation. Only plain supported blocks
// are copied or removed, so linked databases, files and comments stay intact.
function simpleNativeTree(state, id, forReplacement = false) {
  const seen = new Set(), result = [];
  function visit(blockId, parentId, depth) {
    if (seen.has(blockId) || seen.size >= 100 || depth > 20) {
      throw new ToolError('LIMIT_EXCEEDED', 'زیرشاخه چرخه‌ای یا بیش از سقف ۱۰۰ بلاک و عمق ۲۰ است.');
    }
    const info = simpleNativeBlock(state, blockId, true, forReplacement);
    const columns = info.type === 'simple_columns', column = info.type === 'simple_column';
    const table = info.type === 'simple_table', row = info.type === 'simple_table_row', cell = info.type === 'simple_table_cell';
    const childTypes = (type) => info.children.every((child) => describeNativeBlock(state, child).type === type);
    const parentType = parentId === undefined || parentId === state.rootId ? null : describeNativeBlock(state, parentId).type;
    if (parentId !== undefined && info.parent_id !== parentId ||
        info.children.length && !containerTypes.has(info.type) && !structuralTypes.has(info.type) ||
        table && (!info.children.length || info.children.length > 10 || !childTypes('simple_table_row') ||
          new Set(info.children.map((child) => describeNativeBlock(state, child).children.length)).size !== 1) ||
        row && (parentType !== 'simple_table' || !info.children.length || info.children.length > 10 || !childTypes('simple_table_cell')) ||
        cell && (parentType !== 'simple_table_row' || !info.children.length) ||
        columns && (info.children.length < 2 || info.children.length > 4) || column && !info.children.length ||
        columns && info.children.some((child) => describeNativeBlock(state, child).type !== 'simple_column') ||
        column && (parentId === undefined || describeNativeBlock(state, parentId).type !== 'simple_columns')) {
      throw new ToolError('VERSION_CONFLICT', 'ساختار زیرشاخه بلاک معتبر نیست.');
    }
    seen.add(blockId); result.push(info);
    for (const child of info.children) visit(child, blockId, depth + 1);
  }
  visit(id, undefined, 0);
  return result;
}

export function inspectDocumentReplacement(state, blocks) {
  validateNativeBlocks(blocks);
  const roots = state.rootChildren.toArray(), seen = new Set();
  for (const id of roots) {
    const tree = simpleNativeTree(state, id, true);
    if (tree[0].parent_id !== state.rootId) throw new ToolError('VERSION_CONFLICT', 'ساختار ریشه سند معتبر نیست.');
    for (const item of tree) {
      if (seen.has(item.id) || seen.size >= 100) throw new ToolError('LIMIT_EXCEEDED', 'جایگزینی تا ۱۰۰ بلاک ساده پشتیبانی می‌شود.');
      seen.add(item.id);
    }
  }
  return { removed_block_count: seen.size, new_block_count: blocks.length };
}

export function replaceNativeDocument(state, blocks) {
  const counts = inspectDocumentReplacement(state, blocks);
  let ids;
  state.doc.transact(() => {
    for (const id of state.rootChildren.toArray()) deleteNativeRootBlock(state, id, true, true);
    ids = appendNativeBlocks(state, blocks);
  }, 'hambaft-mcp');
  return { ...counts, block_ids: ids };
}

function blockInput(info) {
  return { type: info.type, ...(info.text === null ? {} : { text: info.text }),
    ...(info.type === 'heading' ? { level: info.data.level } : {}),
    ...(info.type === 'todo_list' ? { checked: info.data.checked } : {}),
    ...(info.type === 'math_equation' ? { formula: info.data.formula } : {}) };
}

// Edit supported block properties without replacing unrelated editor metadata.
export function updateNativeBlockProperties(state, id, changes) {
  const info = describeNativeBlock(state, id);
  const keys = Object.keys(changes);
  if (!keys.length || keys.some((key) => !['text', 'level', 'checked'].includes(key))) {
    throw new ToolError('VALIDATION_ERROR', 'حداقل یک تغییر معتبر برای بلاک لازم است.');
  }
  if (changes.level !== undefined && (info.type !== 'heading' || ![1, 2, 3].includes(changes.level)) ||
      changes.checked !== undefined && (info.type !== 'todo_list' || typeof changes.checked !== 'boolean') ||
      changes.text !== undefined && (typeof changes.text !== 'string' || changes.text.length > 100000)) {
    throw new ToolError('INVALID_FIELD_TYPE', 'تغییر با نوع بلاک سازگار نیست.');
  }
  state.doc.transact(() => {
    if (changes.text !== undefined) updateNativeBlock(state, id, changes.text);
    if (changes.level !== undefined || changes.checked !== undefined) {
      const data = { ...info.data };
      if (changes.level !== undefined) data.level = changes.level;
      if (changes.checked !== undefined) data.checked = changes.checked;
      state.blocks.get(id).set('data', JSON.stringify(data));
    }
  }, 'hambaft-mcp');
  return { block_id: id };
}

export function setNativeEquation(state, id, formula) {
  validateEquation(formula);
  const info = simpleNativeBlock(state, id);
  if (info.type !== 'math_equation') throw new ToolError('INVALID_FIELD_TYPE', 'بلاک از نوع فرمول ریاضی نیست.');
  state.doc.transact(() => state.blocks.get(id).set('data', JSON.stringify({ ...info.data, formula })), 'hambaft-mcp');
  return { block_id: id };
}

export function duplicateNativeRootBlock(state, id, includeChildren = false) {
  const tree = includeChildren ? simpleNativeTree(state, id) : [simpleNativeBlock(state, id)];
  const info = tree[0];
  if (tree.some((item) => structuralTypes.has(item.type))) {
    // Copy the validated native subtree in one transaction, including its columns.
    const copies = new Map(), allocated = new Set();
    for (const item of tree) {
      let copy;
      do { copy = blockId(); } while (allocated.has(copy) || state.blocks.has(copy) || state.children.has(copy) || state.texts.has(copy));
      allocated.add(copy); copies.set(item.id, copy);
    }
    const siblings = childrenOf(state, info.parent_id), index = siblings.toArray().indexOf(id);
    state.doc.transact(() => {
      for (const item of tree) {
        const copy = copies.get(item.id), parent = item.id === id ? info.parent_id : copies.get(item.parent_id);
        const block = new Y.Map();
        block.set('id', copy); block.set('ty', item.type); block.set('parent', parent); block.set('children', copy);
        block.set('data', JSON.stringify(item.data));
        state.blocks.set(copy, block); state.children.set(copy, new Y.Array());
        if (textTypes.has(item.type)) {
          block.set('external_id', copy); block.set('external_type', 'text');
          const text = new Y.Text(); state.texts.set(copy, text);
          if (item.text) text.insert(0, item.text);
        }
        if (item.id !== id) state.children.get(parent).push([copy]);
      }
      siblings.insert(index + 1, [copies.get(id)]);
    }, 'hambaft-mcp');
    return { block_id: copies.get(id) };
  }
  const result = insertNativeRootBlocks(state, [blockInput(info)], id, info.parent_id);
  const rootCopy = result.block_ids[0], copies = new Map([[id, rootCopy]]);
  state.blocks.get(rootCopy).set('data', JSON.stringify(info.data));
  for (const child of tree.slice(1)) {
    const parent = copies.get(child.parent_id);
    const [copy] = appendNativeBlocks(state, [blockInput(child)], parent);
    state.blocks.get(copy).set('data', JSON.stringify(child.data));
    copies.set(child.id, copy);
  }
  return { block_id: rootCopy };
}

export function deleteNativeRootBlock(state, id, includeChildren = false, forReplacement = false) {
  const info = forReplacement ? simpleNativeBlock(state, id, true, true) : deletableNativeBlock(state, id, includeChildren);
  const tree = includeChildren && (forReplacement || info.type !== 'file') ? simpleNativeTree(state, id, forReplacement) : [info];
  state.doc.transact(() => {
    for (const item of tree.toReversed()) {
      const block = state.blocks.get(item.id);
      const children = childrenOf(state, item.parent_id), index = children.toArray().indexOf(item.id);
      children.delete(index, 1);
      if (block.has('external_id')) state.texts.delete(block.get('external_id'));
      if (block.has('children')) state.children.delete(block.get('children'));
      state.blocks.delete(item.id);
    }
  }, 'hambaft-mcp');
  return info;
}

export function deletableNativeBlock(state, id, includeChildren = false) {
  const info = describeNativeBlock(state, id);
  if (['simple_column', 'simple_table_row', 'simple_table_cell'].includes(info.type) || info.parent_id !== state.rootId &&
      ['simple_column', 'simple_table_cell'].includes(describeNativeBlock(state, info.parent_id).type) && childrenOf(state, info.parent_id).length === 1) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'ستون باید حداقل یک بلاک داشته باشد.');
  }
  if (includeChildren && info.type !== 'file') {
    const tree = simpleNativeTree(state, id);
    return { ...info, descendant_count: tree.length - 1 };
  }
  if (info.type !== 'file') return simpleNativeBlock(state, id);
  const block = state.blocks.get(id);
  if (info.children.length || !state.rootChildren.toArray().includes(id) || block.get('children') !== id || block.has('external_id')) {
    throw new ToolError('UNSUPPORTED_CAPABILITY', 'فقط بلاک فایل بدون فرزند در سطح اصلی قابل حذف است.');
  }
  return info;
}

export function attachNativeFileBlock(state, url, name) {
  if (typeof url !== 'string' || typeof name !== 'string' || !name.trim()) throw new ToolError('VALIDATION_ERROR', 'نام یا نشانی فایل معتبر نیست.');
  const ids = state.rootChildren.toArray();
  for (const id of ids) {
    const block = state.blocks.get(id);
    if (block instanceof Y.Map && block.get('ty') === 'file') {
      let data; try { data = JSON.parse(block.get('data') ?? '{}'); } catch { throw new ToolError('VERSION_CONFLICT', 'داده فایل معتبر نیست.'); }
      if (!data || typeof data !== 'object') throw new ToolError('VERSION_CONFLICT', 'داده فایل معتبر نیست.');
      if (data.url === url) throw new ToolError('VALIDATION_ERROR', 'فایل قبلاً به سند پیوست شده است.');
    }
  }
  let id;
  do { id = blockId(); } while (state.blocks.has(id) || state.children.has(id));
  state.doc.transact(() => {
    const block = new Y.Map();
    block.set('id', id); block.set('ty', 'file'); block.set('parent', state.rootId); block.set('children', id);
    block.set('data', JSON.stringify({ url, name, url_type: 2 }));
    state.blocks.set(id, block); state.children.set(id, new Y.Array()); state.rootChildren.push([id]);
  }, 'hambaft-mcp');
  return { block_id: id };
}

export function renameNativeFileBlock(state, id, name) {
  const info = describeNativeBlock(state, id);
  if (info.type !== 'file' || typeof name !== 'string' || !name.trim()) throw new ToolError('VALIDATION_ERROR', 'بلاک فایل یا نام آن معتبر نیست.');
  state.doc.transact(() => state.blocks.get(id).set('data', JSON.stringify({ ...info.data, name })), 'hambaft-mcp');
  return { block_id: id, name };
}

export async function mutateDocumentBlocks(context, expectedRevision, action, ...args) {
  const actions = { insert: insertNativeRootBlocks, move: moveNativeRootBlock,
    duplicate: duplicateNativeRootBlock, delete: deleteNativeRootBlock, attach_file: attachNativeFileBlock,
    rename_file: renameNativeFileBlock, update: updateNativeBlockProperties, replace: replaceNativeDocument, equation: setNativeEquation, columns: createNativeColumnLayout, table: createNativeSimpleTable };
  if (!actions[action]) throw new ToolError('UNSUPPORTED_CAPABILITY', 'عملیات بلاک پشتیبانی نمی‌شود.');
  return mutateDocument(context, expectedRevision, (state) => {
    const result = actions[action](state, ...args);
    return action === 'delete' ? { deleted: true, block_id: result.id } : result;
  });
}

export async function mutateDocument(context, expectedRevision, mutate) {
  const state = await readNativeDocument({ ...context, write: true });
  try {
    requireRevision(state.revision, expectedRevision, 'سند پس از خواندن تغییر کرده است.');
    const vector = Y.encodeStateVector(state.doc);
    const result = mutate(state);
    const update = Y.encodeStateAsUpdate(state.doc, vector);
    const current = await readNativeDocument({ ...context, write: true });
    try {
      requireRevision(current.revision, expectedRevision, 'سند هنگام ویرایش تغییر کرده است.');
    } finally { current.doc.destroy(); }
    await context.cloud('/api/workspace/v1/' + context.workspaceId + '/collab/' + context.pageId + '/web-update', context.token, {
      method: 'POST', body: { collab_type: 0, doc_state: Array.from(update) },
    });
    return { page_id: context.pageId, ...result };
  } finally { state.doc.destroy(); }
}
