import { Element as SlateElement } from 'slate';

import { YjsEditor } from '@/application/slate-yjs';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import { assertDocExists, getBlock, getBlockIndex, getChildrenArray, getPageId, getParent } from '@/application/slate-yjs/utils/yjs';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { agentApi, type Agent, saveItem } from '@/components/app/agents/api';
import { EditorContextState } from '@/components/editor/EditorContext';
import { parseMarkdown } from '@/components/editor/parsers/markdown-parser';
import { parsedBlockToSlateElement } from '@/components/editor/parsers/parsed-block-to-slate';
import { runStructuralEdit } from '@/components/editor/utils/structural-selection';

import { getTokenParsed } from '@/application/session/token';
import { buttonFormulaContext } from './button-formula';
import { canEditInteractiveBlock } from './block-data';
import { ButtonAction, createButtonExpander, expandActions, safeButtonUrl } from './button-data';

function insertAt(editor: YjsEditor, anchorId: string, markdown: string, position: string): string {
  const blocks = parseMarkdown(markdown).map(parsedBlockToSlateElement);
  if (!blocks.length) throw new Error('invalidAction');
  const root = editor.sharedRoot;
  const page = getBlock(getPageId(root), root);
  const parent = position === 'top' || position === 'bottom' ? page : getParent(anchorId, root);
  const siblings = parent && getChildrenArray(parent.get(YjsEditorKey.block_children), root);
  const anchor = getBlockIndex(anchorId, root);
  if (!parent || !siblings || (!['top', 'bottom'].includes(position) && anchor < 0)) throw new Error('changed');
  const index = position === 'top' ? 0 : position === 'bottom' ? siblings.length : anchor + (position === 'above' ? 0 : 1);
  const doc = assertDocExists(root);
  let ids: string[] = [];
  runStructuralEdit(editor, () => doc.transact(() => {
    ids = slateContentInsertToYData(parent.get(YjsEditorKey.block_id), index, blocks as SlateElement[], doc);
  }, CollabOrigin.LocalManual));
  return ids[ids.length - 1] || anchorId;
}

export type ButtonConfirmReason = 'agent' | 'email' | 'integration' | 'webhook' | 'slack' | 'bulk';

export async function runButtonActions(
  editor: YjsEditor, blockId: string, context: EditorContextState, actions: ButtonAction[],
  confirm: (message: string, reason?: ButtonConfirmReason) => boolean, progress: (count: number) => void
): Promise<'completed' | 'cancelled'> {
  let belowAnchor = blockId, topAnchor: string | undefined;
  return runConfiguredButtonActions({
    canRun: () => canEditInteractiveBlock(editor, blockId, BlockType.TemplateButtonBlock),
    formula: buttonFormulaContext(),
    insertContent: (markdown, position) => {
      if (position === 'top' && topAnchor) {
        topAnchor = insertAt(editor, topAnchor, markdown, 'below');
      } else {
        const last = insertAt(editor, position === 'below' ? belowAnchor : blockId, markdown, position);
        if (position === 'below') belowAnchor = last;
        if (position === 'top') topAnchor = last;
      }
    },
  }, context, actions, confirm, progress);
}

type ButtonRunTarget = {
  canRun: () => boolean;
  insertContent: (markdown: string, position: string) => void | Promise<void>;
  formula?: ReturnType<typeof buttonFormulaContext>;
  row?: { databaseId: string; rowId: string };
};

export async function runConfiguredButtonActions(
  target: ButtonRunTarget, context: Pick<EditorContextState, 'workspaceId' | 'viewId' | 'navigateToView'>,
  actions: ButtonAction[],
  confirm: (message: string, reason?: ButtonConfirmReason) => boolean, progress: (count: number) => void
): Promise<'completed' | 'cancelled'> {
  if (actions.length > 8) throw new Error('invalidAction');
  const userId = getTokenParsed()?.user.id;
  const initial: Record<string, string> = { workspace_id: context.workspaceId, page_id: context.viewId,
    now: new Date().toISOString(), ...(userId ? { user_id: userId } : {}),
    ...(target.row ? { row_id: target.row.rowId, database_id: target.row.databaseId } : {}) };
  const plan = expandActions(actions, initial, target.formula);

  // Validate navigation before any earlier action can write data.
  for (const action of plan) {
    if (action.type === 'edit_current_row' && !target.row) throw new Error('invalidAction');
    if (action.type === 'send_notification' && action.recipient_mode === 'property' && !target.row) throw new Error('invalidAction');
    if (target.row && action.type === 'insert_content' &&
        (action.markdown.length > 50000 || action.position && action.position !== 'below')) throw new Error('invalidAction');
    if (action.type === 'open_url' && !safeButtonUrl(action.url)) throw new Error('invalidUrl');
    if ((action.type === 'open_page' || action.type === 'open_form') && !context.navigateToView) throw new Error('unavailable');
  }

  let completed = 0;
  const call = <T = unknown,>(type: string, args: Record<string, string>) =>
    agentApi<T>(context.workspaceId, 'block-actions', 'POST', { type, args });
  // Browsers require a user gesture to open a window. Reserve it before the
  // first asynchronous action and close unused windows if the run stops.
  const windows: Window[] = [];
  const expander = createButtonExpander(initial, target.formula);
  let createdRow: { id: string; viewId: string } | undefined;

  try {
    for (const action of plan) {
      if (action.type !== 'open_url') continue;
      const popup = window.open('about:blank', '_blank');

      if (!popup) throw new Error('unavailable');
      popup.opener = null;
      windows.push(popup);
    }

    for (const input of actions) {
      if (!target.canRun()) throw new Error('changed');
      const action = expander.action(input);
      if (!action) continue;
      switch (action.type) {
        case 'insert_content':
          await target.insertContent(action.markdown, action.position || 'below');
          break;
        case 'create_child_page': {
          const result = await call<{ view_id?: string; page_id?: string }>('create_page', {
            parent_id: context.viewId, name: action.page_title, body: action.markdown || '' });
          const id = result.view_id || result.page_id;
          if (!id) throw new Error('action_uncertain');
          expander.created(id, new URL('/app/' + context.workspaceId + '/' + id, window.location.origin).href);
          break;
        }
        case 'add_page': {
          const result = await call<{ row_id?: string; view_id?: string }>('create_database_row', {
            database_id: action.database_id, cells_json: action.cells_json });
          if (!result.row_id || !result.view_id) throw new Error('action_uncertain');
          const url = new URL('/app/' + context.workspaceId + '/' + result.view_id, window.location.origin);
          url.searchParams.set('r', result.row_id);
          createdRow = { id: result.row_id, viewId: result.view_id };
          expander.created(result.row_id, url.href);
          break;
        }
        case 'edit_page':
          await call('rename_page', { page_id: action.page_id, name: action.name });
          break;
        case 'edit_pages': {
          let rowIds = action.row_ids?.split(',').map(id => id.trim()) || [];
          if (action.mode === 'filter') {
            const result = await call<{ row_ids: string[]; has_more: boolean; total: number }>('query_filtered_rows', {
              database_id: action.database_id, filter_json: action.filter_json });
            if (result.has_more || result.total > 100) throw new Error('filterLimit');
            rowIds = result.row_ids;
            if (!rowIds.length) break;
            if (!confirm(String(rowIds.length), 'bulk')) return 'cancelled';
          }
          let updated = 0;
          try {
            for (const rowId of [...new Set(rowIds)]) {
              if (!target.canRun()) throw new Error('changed');
              await call('update_database_row', { database_id: action.database_id, row_id: rowId, cells_json: action.cells_json });
              updated++;
            }
          } catch (error) {
            if (updated) throw new Error('action_uncertain');
            throw error;
          }

          break;
        }
        case 'edit_current_row':
          await call('update_database_row', { database_id: target.row!.databaseId, row_id: target.row!.rowId, cells_json: action.cells_json });
          break;
        case 'send_notification':
          if (action.recipient_mode === 'property') {
            await call('send_notification', { database_id: target.row!.databaseId, row_id: target.row!.rowId,
              person_field_id: action.person_field_id, message: action.message });
          } else await call('send_notification', { user_id: action.user_id, message: action.message });
          break;
        case 'send_webhook':
          if (!confirm(action.url, 'webhook')) return 'cancelled';
          await call('send_webhook', { url: action.url, headers_json: action.headers_json || '{}',
            page_id: target.row?.rowId || context.viewId, ...(target.row ? { database_id: target.row.databaseId, row_id: target.row.rowId } : {}) });
          break;
        case 'send_slack':
          if (!confirm(action.channel + '\n' + action.message, 'slack')) return 'cancelled';
          await call('send_slack', { connection_id: action.connection_id, channel: action.channel, message: action.message });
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
          if (createdRow?.id === action.page_id) await context.navigateToView!(createdRow.viewId, createdRow.id);
          else await context.navigateToView!(action.page_id);
          break;
        case 'open_url': {
          const target = safeButtonUrl(action.url);
          const popup = windows.shift();

          if (!popup || !target) throw new Error('unavailable');
          popup.location.replace(target);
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
    for (const popup of windows) popup.close();
  }
}
