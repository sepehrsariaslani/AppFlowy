import { Element, Node } from 'slate';
import * as Y from 'yjs';

import { traverseBlock } from '@/application/slate-yjs/utils/convert';
import { createBlock, getBlock, getText, initializeDocumentStructure, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';

import { addMeetingActionTasks } from '../ai-meeting.actions';

function fixture() {
  const doc = new Y.Doc();

  initializeDocumentStructure(doc, false, 'meeting-actions');
  const sharedRoot = doc.getMap(YjsEditorKey.data_section);
  const pageId = sharedRoot.get(YjsEditorKey.document).get(YjsEditorKey.page_id) as string;
  const page = getBlock(pageId, sharedRoot);
  const meeting = createBlock(sharedRoot, { ty: BlockType.AIMeetingBlock, data: {} });

  updateBlockParent(sharedRoot, meeting, page, 0);
  const notes = createBlock(sharedRoot, { ty: BlockType.AIMeetingNotesBlock, data: {} });

  updateBlockParent(sharedRoot, notes, meeting, 0);
  const paragraph = createBlock(sharedRoot, { ty: BlockType.Paragraph, data: {} });

  getText(paragraph.get(YjsEditorKey.block_external_id), sharedRoot).insert(0, 'Existing note');
  updateBlockParent(sharedRoot, paragraph, notes, 0);

  return {
    doc,
    editor: { sharedRoot },
    sharedRoot,
    notesId: notes.get(YjsEditorKey.block_id),
  };
}

describe('meeting action tasks', () => {
  it('adds selected actions as unchecked native todo blocks without replacing notes, in one Yjs update', () => {
    const { doc, editor, sharedRoot, notesId } = fixture();
    const updates = jest.fn();

    doc.on('update', updates);
    const count = addMeetingActionTasks(editor, notesId, [' First action ', '', 'Second action']);
    const notes = traverseBlock(notesId, sharedRoot)!;
    const blocks = notes.children.filter(Element.isElement);
    const tasks = blocks.filter((block) => block.type === BlockType.TodoListBlock);

    expect(count).toBe(2);
    expect(blocks.map((block) => Node.string(block))).toEqual(['Existing note', 'First action', 'Second action']);
    expect(tasks.map((task) => task.data)).toEqual([{ checked: false }, { checked: false }]);
    expect(updates).toHaveBeenCalledTimes(1);
    doc.destroy();
  });

  it('caps a single batch to the visible action preview limit', () => {
    const { doc, editor, sharedRoot, notesId } = fixture();
    const count = addMeetingActionTasks(editor, notesId, Array.from({ length: 25 }, (_, index) => `Action ${index + 1}`));
    const notes = traverseBlock(notesId, sharedRoot)!;

    expect(count).toBe(20);
    expect(notes.children.filter((child) => Element.isElement(child) && child.type === BlockType.TodoListBlock)).toHaveLength(20);
    doc.destroy();
  });

  it('rejects targets outside this meeting Notes section', () => {
    const { doc, editor, notesId, sharedRoot } = fixture();
    const paragraph = createBlock(sharedRoot, { ty: BlockType.Paragraph, data: {} });

    expect(() => addMeetingActionTasks(editor, 'missing-notes', ['Action'])).toThrow('Meeting notes section is unavailable');
    expect(() => addMeetingActionTasks(editor, paragraph.get(YjsEditorKey.block_id), ['Action'])).toThrow(
      'Meeting notes section is unavailable'
    );
    expect(addMeetingActionTasks(editor, notesId, [' ', ''])).toBe(0);
    doc.destroy();
  });
});
