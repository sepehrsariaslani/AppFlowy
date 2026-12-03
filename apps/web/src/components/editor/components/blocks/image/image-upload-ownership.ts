import { YjsEditor } from '@/application/slate-yjs';
import { getBlock } from '@/application/slate-yjs/utils/yjs';
import { ImageBlockData, YjsEditorKey } from '@/application/types';

export function imageUploadSource(data: ImageBlockData) {
  return JSON.stringify([data.url, data.image_type, data.source, data.retry_local_url, data.pending_upload_id]);
}

/** Keep source transitions visible even if an unknown type becomes known again
 * before an asynchronous upload finishes. Caption and resize edits remain safe. */
export function watchImageUploadSource(editor: YjsEditor, blockId: string) {
  return watchAttachmentSource(editor, blockId, (data) => imageUploadSource(data as ImageBlockData));
}

export function watchAttachmentSource(editor: YjsEditor, blockId: string, source: (data: unknown) => string) {
  const root = editor.sharedRoot;
  const upload = editor.uploadFile;
  const block = root ? getBlock(blockId, root) : undefined;
  const scopeCurrent = () =>
    YjsEditor.connected(editor) && editor.sharedRoot === root && editor.uploadFile === upload &&
    !editor.readOnly && (!editor.firstBody || editor.firstBody.allowSlateMutation());
  const identity = () => {
    if (!root) return '';
    try {
      if (!block || getBlock(blockId, root) !== block) return undefined;
      const data = JSON.parse(block.get(YjsEditorKey.block_data) || '{}');

      return JSON.stringify([block.get(YjsEditorKey.block_type), source(data)]);
    } catch {
      return undefined;
    }
  };

  const initial = identity();
  let valid = initial !== undefined;
  const changed = () => {
    if (!scopeCurrent() || identity() !== initial) valid = false;
  };

  block?.observe(changed);
  root?.doc?.on('afterTransaction', changed);
  return {
    valid: () => valid && scopeCurrent() && identity() === initial,
    dispose: () => {
      block?.unobserve(changed);
      root?.doc?.off('afterTransaction', changed);
    },
  };
}
