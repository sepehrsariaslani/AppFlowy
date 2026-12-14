import type { YjsEditor } from '@/application/slate-yjs';
import { traverseBlock } from '@/application/slate-yjs/utils/convert';
import { createBlock, executeOperations, getBlock, getChildrenArray, getText, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';

import { getMeetingActionPreview } from './ai-meeting.references';

const MAX_MEETING_ACTION_TASKS = 20;

export function getCurrentMeetingActionSelection(
  editor: YjsEditor, meetingBlockId: string, summaryId: string, expected: readonly string[], selected: ReadonlySet<number>,
) {
  const sharedRoot = editor.sharedRoot;
  const meeting = getBlock(meetingBlockId, sharedRoot);
  const summary = getBlock(summaryId, sharedRoot);

  if (!meeting || meeting.get(YjsEditorKey.block_type) !== BlockType.AIMeetingBlock ||
      !summary || summary.get(YjsEditorKey.block_type) !== BlockType.AIMeetingSummaryBlock ||
      summary.get(YjsEditorKey.block_parent) !== meetingBlockId ||
      getChildrenArray(meeting.get(YjsEditorKey.block_children), sharedRoot)?.toArray()
        .filter((id) => id === summaryId).length !== 1) return null;

  const live = traverseBlock(summaryId, sharedRoot);
  if (!live) return null;
  const { sourceItems } = getMeetingActionPreview(live);

  // Compare only the action text and ordering the user reviewed, not Slate node
  // identity or other sections that can legitimately change during collaboration.
  if (sourceItems.length !== expected.length || sourceItems.some((item, index) => item !== expected[index])) return null;
  return sourceItems.filter((_, index) => selected.has(index));
}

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
