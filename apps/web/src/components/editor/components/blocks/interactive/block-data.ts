import { YjsEditor } from '@/application/slate-yjs';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockData, BlockType } from '@/application/types';
import { writableBlockPath } from '@/components/editor/utils/structural-selection';

export interface HtmlEmbedData extends BlockData { html?: string }
export interface TabData extends BlockData { label?: string }


export function canEditInteractiveBlock(editor: YjsEditor, id: string, type: BlockType): boolean {
  const entry = findSlateEntryByBlockId(editor, id);

  return Boolean(entry && entry[0].type === type && writableBlockPath(editor, entry));
}
