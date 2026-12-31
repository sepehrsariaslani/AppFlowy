import { createEditor, Descendant, Element } from 'slate';

import { BlockType, YjsEditorKey } from '@/application/types';
import { YjsEditor } from '@/application/slate-yjs';

import { addPageMindMapBranch } from '../add-page-mind-map-branch';

function heading(blockId: string, level: number, text: string): Descendant {
  return {
    blockId,
    type: BlockType.HeadingBlock,
    data: { level },
    children: [{ type: YjsEditorKey.text, textId: `${blockId}-text`, children: [{ text }] }],
  } as unknown as Descendant;
}

function paragraph(blockId: string, text: string): Descendant {
  return {
    blockId,
    type: BlockType.Paragraph,
    children: [{ type: YjsEditorKey.text, textId: `${blockId}-text`, children: [{ text }] }],
  } as unknown as Descendant;
}

it('adds a nested heading after the selected branch subtree and before the next peer branch', () => {
  const editor = createEditor() as YjsEditor;

  editor.children = [
    heading('parent', 1, 'Parent'),
    paragraph('paragraph', 'Branch notes'),
    heading('existing-child', 2, 'Existing child'),
    heading('next-peer', 1, 'Next peer'),
  ];

  const newId = addPageMindMapBranch(editor, 'parent', 1);
  const inserted = editor.children[3] as Element;

  expect(newId).toBeTruthy();
  expect(inserted).toMatchObject({ type: BlockType.HeadingBlock, data: { level: 2 } });
  expect(inserted.blockId).toBe(newId);
  expect((editor.children[4] as Element).blockId).toBe('next-peer');
  expect(editor.selection).toBeTruthy();
});

it('adds a page-root branch as a level-one heading at the end of the document', () => {
  const editor = createEditor() as YjsEditor;

  editor.children = [paragraph('existing', 'Existing page text')];
  const newId = addPageMindMapBranch(editor);
  const inserted = editor.children[1] as Element;

  expect(inserted).toMatchObject({ type: BlockType.HeadingBlock, blockId: newId, data: { level: 1 } });
  expect(editor.selection).toBeTruthy();
});

it('does not create a child under a level-six heading or in a read-only editor', () => {
  const editor = createEditor() as YjsEditor;

  editor.children = [heading('last-level', 6, 'Last level')];
  expect(addPageMindMapBranch(editor, 'last-level', 6)).toBeUndefined();
  editor.readOnly = true;
  expect(addPageMindMapBranch(editor)).toBeUndefined();
  expect(editor.children).toHaveLength(1);
});
