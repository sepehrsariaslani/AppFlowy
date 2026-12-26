import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

export type WorkerBlockMarker = { version: 1; instanceId?: string; height?: number };
type Data = { hambaftWorkerBlock?: WorkerBlockMarker };

export function saveWorkerBlock(editor: YjsEditor, blockId: string, previousId: string | undefined, id: string) {
  const entry = findSlateEntryByBlockId(editor, blockId);

  if (!entry || !canEditInteractiveBlock(editor, blockId, BlockType.HtmlEmbedBlock)) throw new Error('changed');
  const current = (entry[0].data as Data)?.hambaftWorkerBlock?.instanceId;

  if (current === id) return;
  if (current !== previousId) throw new Error('changed');
  CustomEditor.setBlockData(editor, blockId, { hambaftWorkerBlock: { version:1, instanceId:id } });
}

export function saveWorkerBlockHeight(
  editor: YjsEditor,
  blockId: string,
  instanceId: string,
  previousHeight: number | undefined,
  nextHeight: number | undefined
) {
  const entry = findSlateEntryByBlockId(editor, blockId);

  if (!entry || !canEditInteractiveBlock(editor, blockId, BlockType.HtmlEmbedBlock)) throw new Error('changed');
  const marker = (entry[0].data as Data)?.hambaftWorkerBlock;

  if (marker?.version !== 1 || marker.instanceId !== instanceId || marker.height !== previousHeight) throw new Error('changed');
  if (nextHeight !== undefined && (!Number.isSafeInteger(nextHeight) || nextHeight < 100 || nextHeight > 10000))
    throw new Error('invalid_height');
  if (marker.height === nextHeight) return;
  const { height: _previousHeight, ...preserved } = marker;

  CustomEditor.setBlockData(editor, blockId, {
    hambaftWorkerBlock: nextHeight === undefined ? preserved : { ...preserved, height: nextHeight },
  });
}
