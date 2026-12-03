import { t } from 'i18next';
import { Editor, Range } from 'slate';
import { ReactEditor } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { getBlockEntry } from '@/application/slate-yjs/utils/editor';
import { notify } from '@/components/_shared/notify';
import { canReplaceTextRange, guardTextRange, runStructuralEdit } from './structural-selection';

/** Keep the asynchronous clipboard read tied to its original document and
 * selection. Never resolve a stale numeric path into a different block. */
export async function pastePlainTextFromClipboard(
  editor: YjsEditor,
  readText: () => Promise<string>,
  isFocused: () => boolean = () => ReactEditor.isFocused(editor)
): Promise<boolean> {
  const selection = editor.selection;
  if (!selection || !isFocused() || !guardTextRange(editor, selection)) return false;

  const range = {
    anchor: { path: [...selection.anchor.path], offset: selection.anchor.offset },
    focus: { path: [...selection.focus.path], offset: selection.focus.offset },
  };
  const root = editor.sharedRoot;
  const firstBody = editor.firstBody;
  const signature = () => {
    const [start, end] = Range.edges(range);
    const first = getBlockEntry(editor, start);
    const last = getBlockEntry(editor, end);
    if (!first || !last) return null;
    return JSON.stringify([first, last, Editor.fragment(editor, range)]);
  };
  let initial: string | null;
  try {
    initial = signature();
  } catch {
    return false;
  }
  if (initial === null) return false;

  const current = () => {
    try {
      return isFocused() && editor.sharedRoot === root && editor.firstBody === firstBody &&
        !!editor.selection && Range.equals(editor.selection, range) &&
        canReplaceTextRange(editor, range) && signature() === initial;
    } catch {
      return false;
    }
  };

  let text: string;
  try {
    text = await readText();
  } catch {
    if (current()) notify.error(t('blockActions.clipboardReadFailed'));
    return false;
  }

  if (!text || !current()) return false;
  return runStructuralEdit(editor, () => {
    if (!current()) return false;
    // Use the existing Slate insertion/deletion plugins with the live expanded
    // selection intact. Do not collapse it before deletion, parse Markdown,
    // or create a rich clipboard fragment.
    editor.insertText(text);
    return true;
  });
}
