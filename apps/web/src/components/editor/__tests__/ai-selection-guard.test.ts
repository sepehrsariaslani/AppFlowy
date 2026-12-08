import { createEditor, Editor, Transforms, type Descendant } from 'slate';

import { captureAISelectionGuard } from '../ai-selection-guard';

function fixture() {
  const editor = createEditor();

  editor.children = [
    { blockId: 'block-a', children: [{ text: 'پیش‌نویس' }] },
    { blockId: 'block-b', children: [{ text: 'پیش‌نویس' }] },
  ] as Descendant[];
  const original = { anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 0], offset: 8 } };

  Transforms.select(editor, original);
  return { editor, original };
}

it('refuses to apply on another block with the same text or after edit access changes', () => {
  const { editor, original } = fixture();
  let writable = true;
  const current = captureAISelectionGuard(editor, () => writable);

  expect(current()).toBe(true);
  Transforms.select(editor, {
    anchor: { path: [1, 0], offset: 0 },
    focus: { path: [1, 0], offset: 8 },
  });
  expect(current()).toBe(false);
  Transforms.select(editor, { anchor: original.focus, focus: original.anchor });
  expect(current()).toBe(true);
  writable = false;
  expect(current()).toBe(false);
});

it('notices intervening changes to the selected text and rejects a collapsed range', () => {
  const { editor, original } = fixture();
  const current = captureAISelectionGuard(editor, () => true);

  Transforms.insertText(editor, 'الف', { at: { path: [0, 0], offset: 2 } });
  Transforms.select(editor, original);
  expect(current()).toBe(false);

  Transforms.collapse(editor);
  expect(captureAISelectionGuard(editor, () => true)()).toBe(false);
});

it('permits a separate block edit when the selection stays exactly the same', () => {
  const { editor } = fixture();
  const current = captureAISelectionGuard(editor, () => true);

  Transforms.insertText(editor, 'متن تازه', { at: { path: [1, 0], offset: 0 } });
  expect(current()).toBe(true);
});

it('rejects a pending replacement after only the selected formatting changes', () => {
  const { editor, original } = fixture();
  const current = captureAISelectionGuard(editor, () => true);
  const originalText = Editor.string(editor, original);

  expect(current()).toBe(true);
  Editor.addMark(editor, 'bold', true);
  expect(Editor.string(editor, original)).toBe(originalText);
  expect(current()).toBe(false);
});
