import { Element, Path, Range, Text } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { YHistoryEditor } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { findSlateEntryByBlockId, getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { assertDocExists, deleteBlock, getBlock, getChildrenArray } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, FieldURLType, ImageType, YjsEditorKey } from '@/application/types';
import { imageUploadLimitCode } from '@/components/editor/components/blocks/image/image-data';
import { reportImageUploadError, setImageUploading } from '@/components/editor/components/blocks/image/image-upload-state';
import { reportPDFUploadError } from '@/components/editor/components/blocks/pdf/pdf-block-state';
import { FileHandler } from '@/utils/file';
import { createPendingUploadId } from '@/utils/pending-upload';
import { writableBlockPath, warnUnsafeSelection } from '@/components/editor/utils/structural-selection';

type AttachmentType = BlockType.ImageBlock | BlockType.PDFBlock | BlockType.FileBlock;
type PendingAttachment = {
  file: File;
  type: AttachmentType;
  token: string;
  recovery: string;
};

function attachmentType(file: File): AttachmentType {
  if (file.type.startsWith('image/')) return BlockType.ImageBlock;
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? BlockType.PDFBlock : BlockType.FileBlock;
}

function placeholder(item: PendingAttachment): Element {
  return {
    type: item.type,
    data: {
      url: '',
      name: item.file.name,
      uploaded_at: Date.now(),
      retry_local_url: item.recovery,
      pending_upload_id: item.token,
      upload_error: false,
      ...(item.type === BlockType.ImageBlock
        ? { image_type: ImageType.External, source: 'upload', upload_error_code: null }
        : { url_type: FieldURLType.Upload }),
    },
    children: [{ type: YjsEditorKey.text, children: [{ text: '' }] }],
  } as Element;
}

function isEmptyLeafParagraph(node: Element): boolean {
  const wrapper = node.children[0];

  return node.type === BlockType.Paragraph &&
    node.children.length === 1 &&
    Element.isElement(wrapper) &&
    wrapper.type === YjsEditorKey.text &&
    wrapper.children.every((child) => Text.isText(child) && child.text === '');
}

// Seal before and after the synchronous operation. A local upload completion
// is a different edit from insertion; never let it absorb unrelated typing.
function historyBoundary(editor: YjsEditor, edit: () => void) {
  editor.flushLocalChanges();
  if (YHistoryEditor.isYHistoryEditor(editor)) editor.undoManager.stopCapturing();
  try {
    edit();
    editor.flushLocalChanges();
  } finally {
    if (YHistoryEditor.isYHistoryEditor(editor)) editor.undoManager.stopCapturing();
  }
}

/** Real clipboard path for image/PDF/file batches. The insertion transaction
 * owns the placeholders; upload completion may only update that same live
 * instance. No local flush is a durable server acknowledgement. */
export async function pasteAttachments(editor: YjsEditor, files: File[]) {
  const selection = editor.selection;
  if (!files.length || !selection || !YjsEditor.connected(editor) || editor.readOnly || editor.firstBody) return;
  if (!Range.isCollapsed(selection)) {
    warnUnsafeSelection();
    return;
  }

  const entry = getBlockEntry(editor);
  if (!entry || !entry[0].blockId || !writableBlockPath(editor, entry)) return;

  const [source, path] = entry;
  const sourceId = source.blockId!;
  const sourceRoot = editor.sharedRoot;
  const upload = editor.uploadFile;
  const signature = JSON.stringify(source);
  const handler = new FileHandler();

  const canWrite = () => YjsEditor.connected(editor) &&
    editor.sharedRoot === sourceRoot &&
    editor.uploadFile === upload &&
    !editor.readOnly && !editor.firstBody;

  const pending = await Promise.all(files.map(async (file): Promise<PendingAttachment> => {
    let recovery = '';
    try {
      const stored = await handler.handleFileUpload(file);
      recovery = stored.id;
      handler.releaseUrl(stored.id);
    } catch {
      // No IndexedDB is not a reason to block a working remote upload.
    }
    return { file, type: attachmentType(file), token: createPendingUploadId(), recovery };
  }));

  const cleanupUnreferenced = () => Promise.all(pending.map(({ recovery }) =>
    recovery ? handler.cleanup(recovery).catch(() => undefined) : undefined
  ));

  const current = canWrite() ? findSlateEntryByBlockId(editor, sourceId) : null;
  if (!current || !Path.equals(current[1], path) || !writableBlockPath(editor, current) ||
      JSON.stringify(current[0]) !== signature || !editor.selection ||
      !Range.equals(selection, editor.selection) || !canWrite()) {
    await cleanupUnreferenced();
    return;
  }

  // Verify the live Yjs insertion slot before touching the document.
  editor.flushLocalChanges();
  const block = getBlock(sourceId, sourceRoot);
  const parentId = block?.get(YjsEditorKey.block_parent);
  const parent = parentId && getBlock(parentId, sourceRoot);
  const siblings = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), sourceRoot);
  const index = siblings ? siblings.toArray().indexOf(sourceId) : -1;
  const parentType = parent && parent.get(YjsEditorKey.block_type);
  if (!parentId || !siblings || index < 0 || !canWrite() ||
      parentType === BlockType.SimpleTableCellBlock || parentType === BlockType.TableCell ||
      parentType === BlockType.SimpleTableRowBlock || parentType === BlockType.ColumnsBlock) {
    await cleanupUnreferenced();
    return;
  }

  const doc = assertDocExists(sourceRoot);
  const replace = isEmptyLeafParagraph(current[0]);
  const nodes = pending.map(placeholder);
  const trailingParagraph = pending[0].type === BlockType.ImageBlock;
  if (trailingParagraph) {
    nodes.push({
      type: BlockType.Paragraph, data: {},
      children: [{ type: YjsEditorKey.text, children: [{ text: '' }] }],
    } as Element);
  }
  let insertedIds: string[] = [];

  historyBoundary(editor, () => {
    doc.transact(() => {
      insertedIds = slateContentInsertToYData(parentId, index + 1, nodes, doc);
      // A failure after partial mutation is not a rollback in Yjs. Never
      // delete the source unless all placeholders exist in the same slot.
      if (replace && insertedIds.length === nodes.length &&
          insertedIds.every((id) => !!getBlock(id, sourceRoot))) {
        deleteBlock(sourceRoot, sourceId);
      }
    }, CollabOrigin.LocalManual);

    const last = insertedIds[insertedIds.length - 1];
    const target = last && findSlateEntryByBlockId(editor, last);
    if (target) editor.select(editor.start(target[1]));
  });

  // Once a recovery id has been put into document history, retain it. Undo,
  // redo, another client or an unacknowledged document write may need it.
  // Garbage collection needs a separate proven retention/ack contract.
  await Promise.all(pending.map(async (item, i) => {
    const id = insertedIds[i];
    if (!id) return;
    const instance = getBlock(id, sourceRoot);
    if (!instance) return;

    const identity = () => {
      const live = getBlock(id, sourceRoot);
      if (live !== instance || live?.get(YjsEditorKey.block_type) !== item.type) return false;
      try {
        const data = JSON.parse(live.get(YjsEditorKey.block_data) || '{}');
        return !data.url && data.pending_upload_id === item.token && data.retry_local_url === item.recovery;
      } catch {
        return false;
      }
    };
    let invalidated = !identity();
    const observe = () => {
      if (!identity() || !canWrite()) invalidated = true;
    };
    doc.on('afterTransaction', observe);
    const liveTarget = () => {
      if (invalidated || !canWrite() || !identity()) return;
      const entry = findSlateEntryByBlockId(editor, id);
      if (!entry || !writableBlockPath(editor, entry) || entry[0].type !== item.type) return;
      const [node] = entry;
      const data = node.data as { url?: string; pending_upload_id?: string; retry_local_url?: string };
      return !data.url && data.pending_upload_id === item.token &&
        data.retry_local_url === item.recovery ? node : undefined;
    };

    if (item.type === BlockType.ImageBlock) setImageUploading(editor, id, true);
    try {
      if (!liveTarget()) return;
      let url: string | undefined;
      let failure: unknown;
      try {
        url = await upload?.(item.file);
        if (!url) failure = new Error('Upload did not complete');
      } catch (error) {
        failure = error;
      }

      if (!liveTarget()) return;
      historyBoundary(editor, () => {
        if (!liveTarget()) return;
        CustomEditor.setBlockData(editor, id, url
          ? { url, retry_local_url: '', pending_upload_id: '', upload_error: false }
          : { pending_upload_id: '', upload_error: true,
              ...(item.type === BlockType.ImageBlock ? { upload_error_code: imageUploadLimitCode(failure) } : {}) });
      });

      if (!url && failure) {
        if (item.type === BlockType.ImageBlock) reportImageUploadError(editor, id, failure);
        if (item.type === BlockType.PDFBlock) reportPDFUploadError(editor, id, failure);
      }
    } finally {
      doc.off('afterTransaction', observe);
      if (item.type === BlockType.ImageBlock) setImageUploading(editor, id, false);
    }
  }));
}
