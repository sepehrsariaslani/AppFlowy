import { Range } from 'slate';
import { guardTextRange, runStructuralEdit } from '@/components/editor/utils/structural-selection';
import { ReactEditor } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { isEmbedBlockTypes } from '@/application/slate-yjs/command/const';
import { getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';

export function withInsertBreak(editor: ReactEditor) {
  const { insertSoftBreak } = editor;

  editor.insertSoftBreak = () => {
    const { selection } = editor;

    if (!selection || !guardTextRange(editor as YjsEditor, selection)) return;

    const entry = getBlockEntry(editor as YjsEditor);

    if (!entry) return;

    const [node] = entry;

    if (!node) return;

    // Flutter falls through its character shortcuts and inserts a literal newline.
    if (node.type === BlockType.CalloutBlock) {
      editor.insertText('\n');
      return;
    }

    if (Range.isCollapsed(selection) && isEmbedBlockTypes(node.type as BlockType)) {
      CustomEditor.addBelowBlock(editor as YjsEditor, node.blockId as string, BlockType.Paragraph, {});
      return;
    }

    insertSoftBreak();
  };

  editor.insertBreak = () => {
    if ((editor as YjsEditor).readOnly) return;

    const { selection } = editor;

    if (!selection || !guardTextRange(editor as YjsEditor, selection)) return;

    if (Range.isCollapsed(selection)) {
      const entry = getBlockEntry(editor as YjsEditor);

      if (!entry) return;

      const [node] = entry;

      if (!node) return;

      if (isEmbedBlockTypes(node.type as BlockType)) {
        CustomEditor.addBelowBlock(editor as YjsEditor, node.blockId as string, BlockType.Paragraph, {});
        return;
      }
    }

    runStructuralEdit(editor as YjsEditor, () => CustomEditor.insertBreak(editor as YjsEditor));
  };

  return editor;
}
