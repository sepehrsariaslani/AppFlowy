import { randomUUID } from 'node:crypto';

import { executeTool, toolCatalog, validateArgs } from './tools.js';
import { executeExtended } from '../local-mcp/workspace-tools.js';
import { Problem, requireId, textValue } from './security.js';
import { sendButtonWebhook, webhookOrigins } from './button-webhook.js';
import { listButtonSlackChannels, sendButtonSlack } from './button-slack.js';
import { buttonPersonRecipients } from './button-recipients.js';

// Only actions explicitly supported by the editor can be invoked here.
const allowed = new Set([
  'search_pages', 'list_databases', 'database_fields', 'query_database',
  'create_database_row', 'update_database_row', 'rename_page', 'create_page',
]);

export async function executeBlockAction(input, principal, { auth, store, messaging, integrations, oauth, env }) {
  if (!input || typeof input.type !== 'string') throw new Problem(400, 'invalid_action');
  if (input.type === 'webhook_origins') return [...webhookOrigins(env || {})];
  if (input.type === 'list_slack_channels') return await listButtonSlackChannels(input.args || {}, principal, { oauth });
  if (input.type === 'send_slack') return await sendButtonSlack(input.args || {}, principal, { oauth });
  if (input.type === 'send_webhook') {
    const args = input.args || {};
    const page_id = requireId(args.page_id);
    const database_id = args.database_id ? requireId(args.database_id) : undefined;
    const row_id = args.row_id ? requireId(args.row_id) : undefined;
    if (Boolean(database_id) !== Boolean(row_id)) throw new Problem(400, 'invalid_arguments');
    return await sendButtonWebhook(args, principal, { auth, env: env || {}, readResource: async token => {
      const context = { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user };
      if (database_id && row_id) {
        const row = await executeExtended('get_database_row', { database_id, row_id }, context);
        return { page_id: row_id, database_id, cells: row.cells || {} };
      }
      await executeExtended('get_page', { page_id }, context);
      return { page_id };
    } });
  }
  if (input.type === 'list_integrations') {
    return (await store.list(principal, 'connection')).filter(row => row.data?.provider === 'mcp')
      .map(row => ({ id: row.id, label: row.data.name || row.id }));
  }
  if (input.type === 'integration_tools' || input.type === 'run_integration') {
    const id = requireId(input.args?.integration_id);
    const connection = await store.get(principal, 'connection', id);
    if (connection.data?.provider !== 'mcp') throw new Problem(403, 'tool_denied');
    const tools = await integrations.catalog(principal, [id]);
    if (input.type === 'integration_tools') return tools.map(tool => ({
      name: tool.remoteName, description: tool.description, parameters: tool.parameters,
    }));
    const name = input.args?.tool_name;
    const tool = tools.find(item => item.connection === id && !item.provider && item.remoteName === name);
    if (!tool) throw new Problem(403, 'tool_denied');
    const raw = input.args?.arguments_json;
    if (typeof raw !== 'string' || raw.length > 20000) throw new Problem(400, 'invalid_arguments');
    let args;
    try { args = JSON.parse(raw); } catch { throw new Problem(400, 'invalid_arguments'); }
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Problem(400, 'invalid_arguments');
    return await integrations.execute(principal, tool, args);
  }
  if (input.type === 'append_row_content') {
    const database_id = requireId(input.args?.database_id);
    const row_id = requireId(input.args?.row_id);
    const markdown = input.args?.markdown;
    if (typeof markdown !== 'string' || markdown.length > 50000 || !markdown.trim()) throw new Problem(400, 'invalid_text');
    const token = await auth.workspace(principal);
    const context = { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user, scope: 'write' };
    const current = await executeExtended('get_row_document', { database_id, row_id, include_revision: true }, context);
    try {
      return await executeExtended('append_row_markdown', {
        database_id, row_id, markdown, expected_revision: current.revision, idempotency_key: randomUUID(),
      }, context);
    } catch (error) {
      if (error?.code === 'PARTIAL_FAILURE') throw new Problem(409, 'action_uncertain');
      throw error;
    }
  }
  if (input.type === 'create_database_row') {
    const tool = toolCatalog.find(item => item.name === input.type);
    validateArgs(tool, input.args);
    const database_id = requireId(input.args.database_id);
    const token = await auth.workspace(principal);
    const views = await executeExtended('list_database_views', { database_id },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
    const view_id = views.find(view => typeof view.view_id === 'string')?.view_id;
    if (!view_id) throw new Problem(409, 'changed');
    const result = await executeTool(input.type, input.args, principal, auth, store);
    return { ...result, view_id };
  }
  if (input.type === 'query_filtered_rows') {
    const database_id = requireId(input.args?.database_id);
    const filters = parseButtonFilter(input.args?.filter_json);
    const token = await auth.workspace(principal);
    const result = await executeExtended('query_database', { database_id, filters, limit: 100 },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
    return { row_ids: result.rows.map(row => row.id), has_more: result.has_more, total: result.total };
  }
  if (input.type === 'list_rows') {
    const database_id = requireId(input.args?.database_id);
    const search = textValue(input.args?.query ?? '', 500);
    const token = await auth.workspace(principal);
    return await executeExtended('query_database', { database_id, limit: 100, ...(search ? { search } : {}) },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
  }
  if (input.type === 'search_forms') {
    const query = textValue(input.args?.query ?? '', 500).toLocaleLowerCase();
    const token = await auth.workspace(principal);
    const folder = await auth.cloud('/api/workspace/' + principal.workspace + '/folder?depth=10', token);
    const found = [];
    const visit = views => { for (const view of views ?? []) {
      if (Number(view.layout) === 9 && typeof view.name === 'string' && view.name.toLocaleLowerCase().includes(query))
        found.push({ id: view.view_id ?? view.id, name: view.name });
      visit(view.children);
    } };
    visit(Array.isArray(folder) ? folder : folder?.children ?? folder?.outline);
    return found.slice(0, 100);
  }
  if (input.type === 'list_members') {
    return (await messaging.listMembers(principal)).filter(member => member.user_id !== principal.user);
  }
  if (input.type === 'send_notification') {
    const args = input.args || {};
    const recipients = args.person_field_id ? await buttonPersonRecipients(args, principal, auth)
      : String(args.user_id || '').split(',').map(id => requireId(id.trim()));
    const content = textValue(input.args?.message, 4000);
    if (!content || !recipients.length || recipients.length > 20 || new Set(recipients).size !== recipients.length)
      throw new Problem(400, 'invalid_arguments');
    // Validate the entire recipient list before sending the first message.
    const members = new Set((await messaging.listMembers(principal)).map(member => member.user_id));
    if (recipients.some(id => !members.has(id))) throw new Problem(403, 'member_denied');
    let sending = false;
    try {
      for (const recipient of recipients) {
        const conversation = await messaging.createDirect(principal, recipient);
        sending = true;
        await messaging.sendMessage(principal, conversation.conversation_id, { content });
      }
    } catch (error) {
      if (sending) throw new Problem(409, 'action_uncertain');
      throw error;
    }
    return { ok: true };
  }
  if (input.type === 'rename_page') {
    validateArgs(toolCatalog.find(item => item.name === input.type), input.args);
    const token = await auth.workspace(principal);
    return await executeExtended('update_page', { page_id: input.args.page_id, name: textValue(input.args.name, 160), idempotency_key: randomUUID() },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
  }
  if (!allowed.has(input.type)) throw new Problem(403, 'action_denied');
  const tool = toolCatalog.find(item => item.name === input.type);
  validateArgs(tool, input.args);
  return await executeTool(input.type, input.args, principal, auth, store);
}

/** Only simple, bounded predicates are accepted. An empty filter must never edit a whole database. */
export function parseButtonFilter(raw) {
  if (typeof raw !== 'string' || raw.length > 20000) throw new Problem(400, 'invalid_arguments');
  let filter;
  try { filter = JSON.parse(raw); } catch { throw new Problem(400, 'invalid_arguments'); }
  const ops = ['equals','not_equals','contains','not_contains','is_empty','is_not_empty','gt','gte','lt','lte'];
  if (!filter || !['and','or'].includes(filter.operator) || !Array.isArray(filter.conditions) ||
      !filter.conditions.length || filter.conditions.length > 20) throw new Problem(400, 'invalid_arguments');
  const conditions = filter.conditions.map(c => {
    if (!c || typeof c.field_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(c.field_id) || !ops.includes(c.operator) ||
        (!['is_empty','is_not_empty'].includes(c.operator) &&
          (!['string','number','boolean'].includes(typeof c.value) || String(c.value).length > 500)))
      throw new Problem(400, 'invalid_arguments');
    return { field_id: c.field_id, operator: c.operator,
      ...(!['is_empty','is_not_empty'].includes(c.operator) ? { value: c.value } : {}) };
  });
  return { operator: filter.operator, conditions };
}
