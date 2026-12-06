import { Editor, Range, Text } from 'slate';

const MAX_SELECTION_SNAPSHOT = 256_000;

function selectionSignature(editor: Editor): string | undefined {
  const selection = editor.selection;

  if (!selection || !Range.isExpanded(selection)) return undefined;
  try {
    const points = Range.edges(selection);

    if (!points.every(({ path, offset }) => {
      const node = Editor.node(editor, path)[0];

      return Text.isText(node) && Number.isInteger(offset) && offset >= 0 && offset <= node.text.length;
    })) return undefined;
    // Include paths and the exact selected fragment, including marks and
    // block identity. Do not compare only displayed text or its preview.
    const signature = JSON.stringify([points, Editor.fragment(editor, selection)]);

    return signature.length <= MAX_SELECTION_SNAPSHOT ? signature : undefined;
  } catch {
    return undefined;
  }
}

export function captureAISelectionGuard(editor: Editor, isCurrentWritable: () => boolean): () => boolean {
  const original = isCurrentWritable() ? selectionSignature(editor) : undefined;

  return () => original !== undefined && isCurrentWritable() && selectionSignature(editor) === original;
}
