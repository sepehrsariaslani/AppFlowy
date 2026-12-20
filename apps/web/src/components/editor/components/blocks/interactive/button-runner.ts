import { Element as SlateElement } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { assertDocExists, getBlockIndex, getParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { agentApi, type Agent, saveItem } from '@/components/app/agents/api';
import { EditorContextState } from '@/components/editor/EditorContext';
import { parseMarkdown } from '@/components/editor/parsers/markdown-parser';
import { parsedBlockToSlateElement } from '@/components/editor/parsers/parsed-block-to-slate';
import { runStructuralEdit } from '@/components/editor/utils/structural-selection';

import { canEditInteractiveBlock } from './block-data';
import { ButtonAction, expandActions, safeButtonUrl } from './button-data';

function insertAfter(editor: YjsEditor, anchorId: string, markdown: string): string {
  const blocks = parseMarkdown(markdown).map(parsedBlockToSlateElement);

  if (!blocks.length) throw new Error('invalidAction');
  const root = editor.sharedRoot;
  const parent = getParent(anchorId, root);
  const index = getBlockIndex(anchorId, root);

  if (!parent || index < 0) throw new Error('changed');
  const doc = assertDocExists(root);
  let ids: string[] = [];

  runStructuralEdit(editor, () => doc.transact(() => {
    ids = slateContentInsertToYData(parent.get(YjsEditorKey.block_id), index + 1, blocks as SlateElement[], doc);
  }, CollabOrigin.LocalManual));
  return ids[ids.length - 1] || anchorId;
}

export async function runButtonActions(
  editor: YjsEditor, blockId: string, context: EditorContextState, actions: ButtonAction[],
  confirm: (message: string, reason?: 'agent' | 'email' | 'integration') => boolean, progress: (count: number) => void
): Promise<'completed' | 'cancelled'> {
  let anchor = blockId;

  return runConfiguredButtonActions({
    canRun: () => canEditInteractiveBlock(editor, blockId, BlockType.TemplateButtonBlock),
    insertContent: markdown => { anchor = insertAfter(editor, anchor, markdown); },
  }, context, actions, confirm, progress);
}

type ButtonRunTarget = {
  canRun: () => boolean;
  insertContent: (markdown: string) => void | Promise<void>;
  row?: { databaseId: string; rowId: string };
};

export async function runConfiguredButtonActions(
  target: ButtonRunTarget, context: Pick<EditorContextState, 'workspaceId' | 'viewId' | 'navigateToView'>,
  actions: ButtonAction[],
  confirm: (message: string, reason?: 'agent' | 'email' | 'integration') => boolean, progress: (count: number) => void
): Promise<'completed' | 'cancelled'> {
  if (actions.length > 8) throw new Error('invalidAction');
  const plan = expandActions(actions, target.row ? { row_id: target.row.rowId, database_id: target.row.databaseId } : {});

  // Validate navigation before any earlier action can write data.
  for (const action of plan) {
    if (action.type === 'edit_current_row' && !target.row) throw new Error('invalidAction');
    if (target.row && action.type === 'insert_content' && action.markdown.length > 50000) throw new Error('invalidAction');
    if (action.type === 'open_url' && !safeButtonUrl(action.url)) throw new Error('invalidUrl');
    if ((action.type === 'open_page' || action.type === 'open_form') && !context.navigateToView) throw new Error('unavailable');
  }

  let completed = 0;
  const call = (type: string, args: Record<string, string>) =>
    agentApi(context.workspaceId, 'block-actions', 'POST', { type, args });
  // Browsers require a user gesture to open a window. Reserve it before the
  // first asynchronous action and close unused windows if the run stops.
  const windows = new Map<ButtonAction, Window>();

  try {
    for (const action of plan) {
      if (action.type !== 'open_url') continue;
      const popup = window.open('about:blank', '_blank');

      if (!popup) throw new Error('unavailable');
      popup.opener = null;
      windows.set(action, popup);
    }

    for (const action of plan) {
      if (!target.canRun()) throw new Error('changed');
      switch (action.type) {
        case 'insert_content':
          await target.insertContent(action.markdown);
          break;
        case 'create_child_page':
          await call('create_page', { parent_id: context.viewId, name: action.page_title, body: action.markdown || '' });
          break;
        case 'add_page':
          await call('create_database_row', { database_id: action.database_id, cells_json: action.cells_json });
          break;
        case 'edit_page':
          await call('rename_page', { page_id: action.page_id, name: action.name });
          break;
        case 'edit_pages':
          for (const rowId of [...new Set(action.row_ids.split(',').map(id => id.trim()))]) {
            if (!target.canRun()) throw new Error('changed');
            await call('update_database_row', { database_id: action.database_id, row_id: rowId, cells_json: action.cells_json });
          }

          break;
        case 'edit_current_row':
          await call('update_database_row', { database_id: target.row!.databaseId, row_id: target.row!.rowId, cells_json: action.cells_json });
          break;
        case 'send_notification':
          await call('send_notification', { user_id: action.user_id, message: action.message });
          break;
        case 'send_email':
          if (!confirm([action.to, action.subject, action.message].join('\n\n'), 'email')) return 'cancelled';
          await agentApi(context.workspaceId, 'mail/' + encodeURIComponent(action.connection_id) + '/send', 'POST', {
            to: action.to, subject: action.subject, body: action.message,
          });
          break;
        case 'run_integration':
          if (!confirm(action.tool_name + '\n' + action.arguments_json, 'integration')) return 'cancelled';
          await call('run_integration', { integration_id: action.integration_id, tool_name: action.tool_name, arguments_json: action.arguments_json });
          break;
        case 'show_confirmation':
          if (!confirm(action.message)) return 'cancelled';
          break;
        case 'open_page':
        case 'open_form':
          await context.navigateToView!(action.page_id);
          break;
        case 'open_url': {
          const target = safeButtonUrl(action.url);
          const popup = windows.get(action);

          if (!popup || !target) throw new Error('unavailable');
          popup.location.replace(target);
          windows.delete(action);
          break;
        }

        case 'send_agent': {
          if (!confirm(action.message, 'agent')) return 'cancelled';
          const agent = await agentApi<Agent>(context.workspaceId, 'objects/agent/' + encodeURIComponent(action.agent_id));

          if (!agent.data.model || !target.canRun()) throw new Error('unavailable');
          const chat = await saveItem<{ name: string }>(context.workspaceId, 'chat', {
            name: agent.data.name, agentId: agent.id, approvalMode: agent.data.approvalMode,
          });

          // A failed response can leave the run's outcome uncertain. Preserve
          // the conversation so the user can check it before retrying.
          await agentApi(context.workspaceId, 'chats/' + chat.id + '/run', 'POST', {
            prompt: action.message, model: agent.data.model,
          });
          break;
        }

        default: throw new Error('invalidAction');
      }

      progress(++completed);
    }

    return 'completed';
  } finally {
    for (const popup of windows.values()) popup.close();
  }
}
