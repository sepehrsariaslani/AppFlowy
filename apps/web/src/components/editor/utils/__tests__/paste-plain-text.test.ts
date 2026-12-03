import { createEditor, Element, Node } from 'slate';
import { withReact } from 'slate-react';

import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { withDelete } from '../../plugins/withDelete';
import { withInsertText } from '../../plugins/withInsertText';
import { pastePlainTextFromClipboard } from '../paste-plain-text';

function setup() {
  const doc = withTestingYDoc('plain-text-paste');
  const blocks = ['first', 'second'].map((text) => ({
    type: BlockType.Paragraph, data: {},
    children: [{ type: YjsEditorKey.text, children: [{ text }] }],
  } as Element));
  slateContentInsertToYData('plain-text-paste', 0, blocks, doc);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));
  withDelete(editor);
  withInsertText(editor);
  editor.connect();
  return { editor, dispose: () => { editor.disconnect(); doc.destroy(); } };
}

it('replaces selected text literally without parsing Markdown and keeps the edit undoable', async () => {
  const f = setup();
  try {
    f.editor.select({ anchor: { path: [0, 0, 0], offset: 1 }, focus: { path: [0, 0, 0], offset: 4 } });
    expect(await pastePlainTextFromClipboard(f.editor, async () => '**سلام**', () => true)).toBe(true);
    expect(f.editor.children.map(Node.string)).toEqual(['f**سلام**t', 'second']);
    expect(f.editor.undoManager.undoStack).toHaveLength(1);
    f.editor.undo();
    expect(f.editor.children.map(Node.string)).toEqual(['first', 'second']);
  } finally { f.dispose(); }
});

it.each(['selection', 'content', 'lock', 'focus', 'disconnect'] as const)(
  'drops a delayed clipboard read when the original target changes: %s', async (change) => {
    const f = setup();
    try {
      f.editor.select({ path: [0, 0, 0], offset: 1 });
      let complete!: (value: string) => void;
      let focused = true;
      const pending = pastePlainTextFromClipboard(f.editor, () => new Promise<string>((resolve) => {
        complete = resolve;
      }), () => focused);
      if (change === 'selection') f.editor.select({ path: [1, 0, 0], offset: 1 });
      if (change === 'content') {
        f.editor.insertText('x');
        f.editor.select({ path: [0, 0, 0], offset: 1 });
      }
      if (change === 'lock') {
        const id = (f.editor.children[0] as Element).blockId;
        f.editor.isElementReadOnly = (node) => node.blockId === id;
      }
      if (change === 'focus') focused = false;
      if (change === 'disconnect') f.editor.disconnect();
      const before = JSON.stringify(f.editor.children);
      complete('must not appear');
      expect(await pending).toBe(false);
      expect(JSON.stringify(f.editor.children)).toBe(before);
    } finally { f.dispose(); }
  }
);
