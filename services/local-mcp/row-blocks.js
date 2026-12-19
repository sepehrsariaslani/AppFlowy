import { readNativeDatabase, describeNativeView } from './native-database.js';
import { parseInlineMarkdown, parseSimpleMarkdown } from './native-document.js';
import { ToolError } from './tool-query.js';

function safeUrl(value, link = false) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || link && url.protocol === 'mailto:') && !url.username && !url.password;
  } catch { return false; }
}

// Convert Markdown structures that have native editor blocks before parsing
// the remaining paragraphs with the shared inline parser.
export function parseRowMarkdown(markdown) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n'), blocks = [], pending = [];
  const flush = () => {
    if (pending.some((line) => line.trim())) blocks.push(...parseSimpleMarkdown(pending.join('\n'), { inline: true }));
    pending.length = 0;
  };
  const cells = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === '```') { fenced = !fenced; pending.push(line); continue; }
    if (fenced) { pending.push(line); continue; }
    const image = line.match(/^!\[([^\]]*)\]\(([^\s()]+)\)$/);
    if (image) { flush(); blocks.push({ type: 'image', url: image[2], ...(image[1] ? { caption: image[1] } : {}) }); continue; }
    if (line.includes('|') && i + 1 < lines.length && cells(lines[i + 1]).every((cell) => /^:?-{3,}:?$/.test(cell))) {
      flush();
      const rows = [cells(line)], separator = cells(lines[++i]);
      if (separator.length !== rows[0].length) throw new ToolError('VALIDATION_ERROR', 'ساختار جدول Markdown معتبر نیست.');
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) rows.push(cells(lines[++i]));
      if (rows.some((row) => row.length !== separator.length || row.some((cell) => {
        const runs = parseInlineMarkdown(cell);
        return runs.some((run) => run.attributes && Object.keys(run.attributes).length);
      }))) throw new ToolError('UNSUPPORTED_CAPABILITY', 'قالب‌بندی درون سلول جدول پشتیبانی نمی‌شود.');
      blocks.push({ type: 'table', rows, header_row: true }); continue;
    }
    if (line === '$$') {
      flush(); const formula = [];
      while (++i < lines.length && lines[i] !== '$$') formula.push(lines[i]);
      if (i === lines.length) throw new ToolError('VALIDATION_ERROR', 'فرمول Markdown بسته نشده است.');
      blocks.push({ type: 'math_equation', formula: formula.join('\n') }); continue;
    }
    pending.push(line);
  }
  flush();
  if (!blocks.length || blocks.length > 100) throw new ToolError('LIMIT_EXCEEDED', 'Markdown باید بین ۱ تا ۱۰۰ بلاک داشته باشد.');
  return blocks;
}

// Resolve references with the current user's permissions before encoding editor blocks.
export async function prepareRowBlocks(blocks, context, documentId, authorizeDatabase, attachmentPrefix) {
  const result = [];
  for (const block of blocks) {
    if (block.type === 'link') {
      if (!safeUrl(block.url, true) || typeof block.text !== 'string' || !block.text || Object.keys(block).some((k) => !['type', 'text', 'url'].includes(k))) {
        throw new ToolError('VALIDATION_ERROR', 'پیوند بلاک معتبر نیست.');
      }
      result.push({ type: 'paragraph', text: block.text, runs: [{ text: block.text, attributes: { href: block.url } }] });
    } else if (block.type === 'image' || block.type === 'attachment') {
      if (Object.keys(block).some((k) => !['type', 'url', 'file_id', 'name', 'caption'].includes(k)) ||
          Boolean(block.url) === Boolean(block.file_id) || block.url && !safeUrl(block.url) ||
          block.type === 'attachment' && !block.name || block.file_id && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(block.file_id)) {
        throw new ToolError('VALIDATION_ERROR', 'نشانی یا شناسه فایل معتبر نیست.');
      }
      let url = block.url;
      if (block.file_id) {
        const path = `/api/file_storage/${context.workspaceId}/v1/blob/${documentId}/${block.file_id}`;
        await context.cloud(path, context.token, { binary: true });
        url = attachmentPrefix(context.origin, context.workspaceId, documentId) + block.file_id;
      }
      result.push(block.type === 'image' ? { type: '_image', nativeType: 'image', nativeData: {
        url, image_type: 2, ...(block.file_id ? { source: 'upload' } : {}), ...(block.caption ? { caption: block.caption } : {}),
      } } : { type: '_attachment', nativeType: 'file', nativeData: { url, name: block.name, url_type: block.file_id ? 2 : 1 } });
    } else if (block.type === 'database_view') {
      if (Object.keys(block).some((k) => !['type', 'database_id', 'view_id'].includes(k))) throw new ToolError('VALIDATION_ERROR', 'نمای پایگاه معتبر نیست.');
      const base = '/api/workspace/' + context.workspaceId;
      await authorizeDatabase(context.cloud, context.token, base, block.database_id);
      const folder = await context.cloud(base + '/folder?' + new URLSearchParams({ root_view_id: block.view_id, depth: '1' }), context.token);
      if (folder?.view_id !== block.view_id) throw new ToolError('PERMISSION_DENIED', 'مجوز مشاهده نمای پایگاه تأیید نشد.');
      const state = await readNativeDatabase({ ...context, databaseId: block.database_id });
      try {
        const view = describeNativeView(state, block.view_id);
        const type = { 0: 'grid', 1: 'board', 2: 'calendar', 3: 'chart', 4: 'list', 5: 'gallery',
          6: 'feed', 8: 'timeline', 9: 'dashboard' }[Number(view.layout)];
        if (!type) throw new ToolError('UNSUPPORTED_CAPABILITY', 'چیدمان این نما پشتیبانی نمی‌شود.');
        result.push({ type: '_database_view', nativeType: type, nativeData: { parent_id: documentId,
          database_id: block.database_id, view_id: block.view_id, view_ids: [block.view_id] } });
      } finally { state.doc.destroy(); }
    } else {
      result.push(block.runs && block.text === undefined
        ? { ...block, text: block.runs.map((run) => run.text).join('') } : block);
    }
  }
  return result;
}
