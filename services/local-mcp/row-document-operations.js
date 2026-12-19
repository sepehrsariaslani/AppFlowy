import { appendNativeBlocks, deleteNativeRootBlock, describeNativeBlock, mutateDocument, moveNativeRootBlock, readNativeRichText,
  readNativeDocument, replaceNativeDocument, setNativeRichText, updateNativeBlockProperties, validateNativeBlocks } from './native-document.js';
import { markRowDocumentNonempty, ensureRowDocument, resolveRowDocument } from './row-document.js';
import { prepareRowBlocks } from './row-blocks.js';
import { requireRevision, withNativeWriteLock } from './native-revision.js';
import * as Y from 'yjs';
import { ToolError } from './tool-query.js';

const containers = new Set(['toggle_list', 'callout', 'quote', 'todo_list', 'bulleted_list', 'numbered_list']);

export function validateRowAction(op) {
  const allowed = {
    append: ['blocks'], update: ['block_id', 'text', 'runs', 'level', 'checked'],
    move: ['block_id', 'parent_id', 'after_block_id', 'include_children'], delete: ['block_id', 'include_children', 'confirm'],
  }[op.action];
  if (!allowed || Object.keys(op).some((key) => key !== 'action' && !allowed.includes(key)) ||
      op.action === 'append' && !op.blocks?.length || op.action !== 'append' && !op.block_id ||
      op.action === 'update' && !['text', 'runs', 'level', 'checked'].some((key) => op[key] !== undefined) ||
      op.action === 'delete' && op.confirm !== true) {
    throw new ToolError('VALIDATION_ERROR', 'ساختار عملیات بلاک معتبر نیست.');
  }
}

export async function prepareRowTree(blocks, context, documentId, authorizeDatabase, attachmentPrefix) {
  let count = 0;
  async function visit(input, depth) {
    if (!Array.isArray(input) || !input.length || depth > 5) throw new ToolError('VALIDATION_ERROR', 'ساختار بلاک‌های تو در تو معتبر نیست.');
    const result = [];
    for (const raw of input) {
      if (++count > 100) throw new ToolError('LIMIT_EXCEEDED', 'سقف ۱۰۰ بلاک رعایت نشده است.');
      const { children, ...block } = raw;
      if (children && (!containers.has(block.type) || !Array.isArray(children))) {
        throw new ToolError('VALIDATION_ERROR', 'این نوع بلاک فرزند نمی‌پذیرد.');
      }
      const [prepared] = await prepareRowBlocks([block], context, documentId, authorizeDatabase, attachmentPrefix);
      validateNativeBlocks([prepared]);
      result.push({ ...prepared, ...(children?.length ? { children: await visit(children, depth + 1) } : {}) });
    }
    return result;
  }
  return visit(blocks, 0);
}

const shallow = (blocks) => blocks.map(({ children, ...block }) => block);

function appendTreeChildren(state, blocks, ids) {
  for (const [index, block] of blocks.entries()) {
    if (!block.children?.length) continue;
    const children = appendNativeBlocks(state, shallow(block.children), ids[index]);
    appendTreeChildren(state, block.children, children);
  }
}

function appendTree(state, blocks) {
  const ids = appendNativeBlocks(state, shallow(blocks));
  appendTreeChildren(state, blocks, ids);
  return ids;
}

function blockSnapshot(state, ids, parents) {
  const blocks = [...ids].sort().map((id) => {
    const block = state.blocks.get(id);
    if (!(block instanceof Y.Map)) return [id, null];
    const text = state.texts.get(block.get('external_id')), children = state.children.get(block.get('children'));
    return [id, [block.get('ty'), block.get('parent'), block.get('data'), block.get('external_id'),
      text instanceof Y.Text ? text.toDelta() : null, children instanceof Y.Array ? children.toArray() : null]];
  });
  const orders = [...parents].sort().map((id) => {
    const parent = state.blocks.get(id), list = parent instanceof Y.Map && state.children.get(parent.get('children'));
    return [id, list instanceof Y.Array ? list.toArray() : null];
  });
  return JSON.stringify([blocks, orders]);
}

function applyOperation(state, op, tree) {
  switch (op.action) {
    case 'append': return { block_ids: appendTree(state, tree) };
    case 'replace': {
      const result = replaceNativeDocument(state, shallow(tree));
      appendTreeChildren(state, tree, result.block_ids);
      return result;
    }
    case 'update': {
      const info = describeNativeBlock(state, op.block_id);
      const changes = Object.fromEntries(['text', 'level', 'checked'].filter((key) => op[key] !== undefined).map((key) => [key, op[key]]));
      if (op.runs !== undefined && op.text !== undefined) throw new ToolError('VALIDATION_ERROR', 'متن و بخش‌های قالب‌دار هم‌زمان پذیرفته نمی‌شوند.');
      if (op.text !== undefined && info.type !== 'code') {
        const runs = readNativeRichText(state, op.block_id);
        if (runs.some((run) => run.attributes)) {
          if (runs.length !== 1) throw new ToolError('VALIDATION_ERROR', 'برای متن چندقالبی، بخش‌های قالب‌دار را ارسال کنید.');
          setNativeRichText(state, op.block_id, [{ text: op.text, attributes: runs[0].attributes }]);
          delete changes.text;
        }
      }
      if (Object.keys(changes).length) updateNativeBlockProperties(state, op.block_id, changes);
      if (op.runs !== undefined) setNativeRichText(state, op.block_id, op.runs);
      if (op.text === undefined && !Object.keys(changes).length && op.runs === undefined) throw new ToolError('VALIDATION_ERROR', 'تغییر بلاک لازم است.');
      return { block_id: op.block_id };
    }
    case 'move': return moveNativeRootBlock(state, op.block_id, op.after_block_id ?? null, op.parent_id, op.include_children ?? false);
    case 'delete': {
      if (op.confirm !== true) throw new ToolError('VALIDATION_ERROR', 'تأیید صریح حذف لازم است.');
      const info = describeNativeBlock(state, op.block_id);
      if (info.children.length && !op.include_children) throw new ToolError('VALIDATION_ERROR', 'حذف فرزندان نیازمند تأیید جداگانه است.');
      deleteNativeRootBlock(state, op.block_id, op.include_children ?? false, true);
      return { block_id: op.block_id, deleted: true };
    }
    default: throw new ToolError('VALIDATION_ERROR', 'عملیات بلاک معتبر نیست.');
  }
}

// A row is written in one Yjs update. Different rows can still fail independently.
export async function runRowDocumentOperations(context, args, operations, authorizeDatabase, listDatabases, attachmentPrefix) {
  if (operations.some((op) => ['delete', 'replace'].includes(op.action)) &&
      !String(context.scope ?? '').split(/\s+/).includes('delete')) {
    throw new ToolError('PERMISSION_DENIED', 'مجوز حذف برای این عملیات لازم است.');
  }
  const key = JSON.stringify([context.workspaceId, 'row-document', args.row_id]);
  return withNativeWriteLock(key, async () => {
    const info = await resolveRowDocument(context, args.database_id, args.row_id, authorizeDatabase, listDatabases, true);
    const trees = [];
    for (const op of operations) trees.push(op.blocks ? await prepareRowTree(op.blocks, context, info.documentId, authorizeDatabase, attachmentPrefix) : null);
    let revision = args.expected_revision;
    if (!info.exists) {
      if (operations.some((op) => op.action !== 'append')) throw new ToolError('RESOURCE_NOT_FOUND', 'ابتدا سند ردیف را بسازید.');
      const created = await ensureRowDocument(context, args, authorizeDatabase, listDatabases);
      revision = created.document_revision;
    }
    const touched = new Set(), parents = new Set();
    let expected;
    const result = await mutateDocument(info.native, revision, (state) => {
      const results = operations.map((op, index) => {
        parents.add(state.rootId);
        if (op.block_id) {
          const before = describeNativeBlock(state, op.block_id);
          parents.add(before.parent_id);
          if (op.parent_id) parents.add(op.parent_id);
          const visit = (id) => {
            if (touched.has(id)) return;
            touched.add(id);
            if (op.action === 'delete' || op.action === 'move') {
              for (const child of describeNativeBlock(state, id).children) visit(child);
            }
          };
          visit(op.block_id);
        }
        const outcome = applyOperation(state, op, trees[index]);
        const collect = (id) => {
          if (touched.has(id)) return;
          if (touched.size >= 1000) throw new ToolError('LIMIT_EXCEEDED', 'تعداد بلاک‌های تغییر از سقف مجاز بیشتر است.');
          touched.add(id);
          if (state.blocks.has(id)) for (const child of describeNativeBlock(state, id).children) collect(child);
        };
        for (const id of outcome.block_ids ?? (outcome.block_id ? [outcome.block_id] : [])) collect(id);
        return outcome;
      });
      expected = blockSnapshot(state, touched, parents);
      return { results };
    });
    let current, documentRevision;
    try {
      current = await readNativeDocument(info.native);
      documentRevision = current.revision;
      if (blockSnapshot(current, touched, parents) !== expected) {
        throw new ToolError('VERSION_CONFLICT', 'بلاک‌های بازخوانی‌شده با تغییر مطابقت ندارند.');
      }
    } catch (error) {
      throw new ToolError('PARTIAL_FAILURE', 'نوشتن انجام شد اما بازخوانی بلاک‌ها تأیید نشد.', false,
        { document_id: info.documentId, results: result.results, cause: error.code ?? 'UPSTREAM_ERROR' });
    } finally { current?.doc.destroy(); }
    if (operations.some((op) => ['append', 'replace'].includes(op.action))) {
      try { await markRowDocumentNonempty(context, args.database_id, args.row_id); }
      catch (error) { throw new ToolError('PARTIAL_FAILURE', 'سند نوشته شد اما وضعیت نمایش ردیف تأیید نشد.', false,
        { document_id: info.documentId, cause: error.code ?? 'UPSTREAM_ERROR' }); }
    }
    return { row_id: args.row_id, document_id: info.documentId, revision: documentRevision, results: result.results };
  });
}
