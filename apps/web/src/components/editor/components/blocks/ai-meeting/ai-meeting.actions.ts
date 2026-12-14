import type { YjsEditor } from '@/application/slate-yjs';
import { createBlock, executeOperations, getBlock, getChildrenArray, getText, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';

const MAX_MEETING_ACTION_TASKS = 20;

/** Adds explicitly selected summary actions as native unchecked todo blocks in this meeting's Notes. */
export function addMeetingActionTasks(editor: YjsEditor, meetingBlockId: string, notesBlockId: string, actionItems: string[]) {
  const sharedRoot = editor.sharedRoot;
  const meetingBlock = getBlock(meetingBlockId, sharedRoot);
  const notesBlock = getBlock(notesBlockId, sharedRoot);
  const meetingChildren = meetingBlock && getChildrenArray(meetingBlock.get(YjsEditorKey.block_children), sharedRoot);
  const notesChildren = notesBlock && getChildrenArray(notesBlock.get(YjsEditorKey.block_children), sharedRoot);

  if (!meetingBlock || meetingBlock.get(YjsEditorKey.block_type) !== BlockType.AIMeetingBlock ||
      !notesBlock || notesBlock.get(YjsEditorKey.block_type) !== BlockType.AIMeetingNotesBlock ||
      notesBlock.get(YjsEditorKey.block_parent) !== meetingBlockId ||
      meetingChildren?.toArray().filter((id) => id === notesBlockId).length !== 1 || !notesChildren) {
    throw new Error('Meeting notes section is unavailable');
  }

  const items = actionItems.map((item) => item.trim()).filter(Boolean).slice(0, MAX_MEETING_ACTION_TASKS);

  if (!items.length) return 0;

  executeOperations(
    sharedRoot,
    items.map((item) => () => {
      const task = createBlock(sharedRoot, { ty: BlockType.TodoListBlock, data: { checked: false } });
      const taskText = getText(task.get(YjsEditorKey.block_external_id), sharedRoot);
      if (!taskText) throw new Error('Meeting notes could not be updated');

      taskText.insert(0, item);
      updateBlockParent(sharedRoot, task, notesBlock, notesChildren.length);
    }),
    'addMeetingActionTasks'
  );

  return items.length;
}
