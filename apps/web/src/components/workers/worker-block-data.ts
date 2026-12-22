import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

type Data = { hambaftWorkerBlock?: { version: 1; instanceId?: string } };

export function saveWorkerBlock(editor: YjsEditor, blockId: string, previousId: string | undefined, id: string) {
  const entry = findSlateEntryByBlockId(editor, blockId);

  if (!entry || !canEditInteractiveBlock(editor, blockId, BlockType.HtmlEmbedBlock)) throw new Error('changed');
  const current = (entry[0].data as Data)?.hambaftWorkerBlock?.instanceId;

  if (current === id) return;
  if (current !== previousId) throw new Error('changed');
  CustomEditor.setBlockData(editor, blockId, { hambaftWorkerBlock: { version:1, instanceId:id } });
}
